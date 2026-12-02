"""Nearby grocery locations and optional Kroger shelf prices."""
import base64
import json
import math
import os
import re
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from decimal import Decimal, InvalidOperation

USDA_STORES="https://services1.arcgis.com/RLQu0rK7h4kbsBq5/arcgis/rest/services/snap_retailer_location_data/FeatureServer/0/query"
KROGER='https://api.kroger.com/v1'
BRANDS={
 'aldi':'aldi.us','kroger':'kroger.com','publix':'publix.com','walmart':'walmart.com',
 'target':'target.com','wegmans':'wegmans.com','whole foods market':'wholefoodsmarket.com',
 "trader joe's":'traderjoes.com','safeway':'safeway.com','food lion':'foodlion.com',
 'h-e-b':'heb.com','meijer':'meijer.com','lidl':'lidl.com','costco':'costco.com',
}
_cache={}
_lock=threading.Lock()

class NoRedirect(urllib.request.HTTPRedirectHandler):
 def redirect_request(self,*args,**kwargs):return None

def read(url,parameters=None,headers=None):
 data=urllib.parse.urlencode(parameters).encode() if parameters is not None else None
 req=urllib.request.Request(url,data=data,headers={'User-Agent':'PantriPortal grocery planning (https://www.pantriportal.com/)','Accept':'application/json',**(headers or {})})
 with urllib.request.build_opener(NoRedirect()).open(req,timeout=8) as response:
  raw=response.read(2_000_001)
  if len(raw)>2_000_000:raise ValueError('Unexpected grocery data size')
  return json.loads(raw)

def cached(key,seconds,load):
 now=time.monotonic()
 with _lock:
  hit=_cache.get(key)
  if hit and hit[0]>now:return hit[1]
 result=load()
 with _lock:
  if len(_cache)>=256:_cache.pop(next(iter(_cache)))
  _cache[key]=(now+seconds,result)
 return result

def kroger_enabled():
 return bool(os.environ.get('PANTRY_KROGER_CLIENT_ID') and os.environ.get('PANTRY_KROGER_CLIENT_SECRET'))

def kroger_headers():
 def grant():
  pair=os.environ['PANTRY_KROGER_CLIENT_ID']+':'+os.environ['PANTRY_KROGER_CLIENT_SECRET']
  return read(KROGER+'/connect/oauth2/token',{'grant_type':'client_credentials','scope':'product.compact'},
   {'Authorization':'Basic '+base64.b64encode(pair.encode()).decode()})['access_token']
 return {'Authorization':'Bearer '+cached(('kroger-token',),1200,grant)}

def kroger_data(path,filters):
 return read(KROGER+path+'?'+urllib.parse.urlencode(filters),headers=kroger_headers()).get('data',[])

def miles(lat,lon,other_lat,other_lon):
 delta=math.sin(math.radians(other_lat-lat)/2)**2
 delta+=math.cos(math.radians(lat))*math.cos(math.radians(other_lat))*math.sin(math.radians(other_lon-lon)/2)**2
 return round(3958.8*2*math.asin(min(1,math.sqrt(delta))),1)

def store_icon(brand):
 normalized=brand.lower().replace('’',"'").strip()
 domain=next((domain for name,domain in BRANDS.items() if normalized==name or normalized.startswith((name+' ',name+'#',name+'-'))),None)
 return 'https://www.google.com/s2/favicons?'+urllib.parse.urlencode({'domain':domain,'sz':64}) if domain else ''

def usda_stores(zip_code,radius=15):
 place=read('https://api.zippopotam.us/us/'+zip_code)['places'][0]
 lat,lon=float(place['latitude']),float(place['longitude'])
 if not (-90<=lat<=90 and -180<=lon<=180):raise ValueError('Unexpected location coordinates')
 dy=radius/69;dx=dy/max(0.12,math.cos(math.radians(lat)))
 filters={'f':'json','where':"Store_Type IN ('Super Store','Supermarket','Grocery Store','Large Grocery Store','Medium Grocery Store','Small Grocery Store')",
  'geometryType':'esriGeometryEnvelope','geometry':f'{lon-dx:.5f},{lat-dy:.5f},{lon+dx:.5f},{lat+dy:.5f}',
  'inSR':4326,'returnGeometry':'false','resultRecordCount':500,
  'outFields':'Record_ID,Store_Name,Store_Street_Address,City,State,Zip_Code,Latitude,Longitude'}
 stores=[];seen=set()
 for feature in read(USDA_STORES+'?'+urllib.parse.urlencode(filters))['features']:
  row=feature['attributes'];name=row['Store_Name'].strip()[:120]
  if not name or row['Latitude'] is None or row['Longitude'] is None:continue
  store_lat,store_lon=float(row['Latitude']),float(row['Longitude'])
  distance=miles(lat,lon,store_lat,store_lon)
  if distance>radius:continue
  address=', '.join(str(row[k]) for k in ('Store_Street_Address','City','State','Zip_Code') if row.get(k))
  identity=(name.casefold(),address.casefold())
  if identity in seen:continue
  seen.add(identity)
  stores.append({'id':'usda:'+str(row['Record_ID']),'name':name,'address':address,
   'distance':distance,'location':f'{store_lat},{store_lon}','icon':store_icon(name)})
 return sorted(stores,key=lambda x:x['distance'])[:24]

def kroger_stores(zip_code,radius=15):
 result=[]
 try:
  center=read('https://api.zippopotam.us/us/'+zip_code)['places'][0]
  origin=(float(center['latitude']),float(center['longitude']))
 except (OSError,ValueError,KeyError,TypeError,IndexError):origin=None
 for row in kroger_data('/locations',{'filter.zipCode.near':zip_code,'filter.radiusInMiles':radius,'filter.limit':12}):
  identifier=str(row.get('locationId',''))
  if not re.fullmatch(r'\d{4,12}',identifier):continue
  address=row.get('address',{});name=str(row.get('name') or 'Kroger-family store')[:120]
  geo=row.get('geolocation') or {}
  try:distance=miles(*origin,float(geo['latitude']),float(geo['longitude'])) if origin else None
  except (KeyError,ValueError,TypeError):distance=None
  if distance is not None and distance>radius:continue
  result.append({'distance':distance,'id':'kroger:'+identifier,'name':name,'address':', '.join(str(address.get(k)) for k in ('addressLine1','city','state','zipCode') if address.get(k)),
   'phone':str(row.get('phone',''))[:40],'icon':store_icon(str(row.get('chain',''))) or store_icon('Kroger'),'live_prices':True})
 return result

PROVIDER_ERRORS=(OSError,ValueError,KeyError,TypeError,IndexError)

def nearby(zip_code,radius=15):
 stores=[];warnings=[]
 try:stores=cached(('usda',zip_code,radius),3600,lambda:usda_stores(zip_code,radius))
 except PROVIDER_ERRORS:warnings.append('The nearby map directory did not respond. Use the map search or add a store by name.')
 if kroger_enabled():
  try:stores=cached(('kroger-locations',zip_code,radius),1800,lambda:kroger_stores(zip_code,radius))+stores
  except PROVIDER_ERRORS:warnings.append('Kroger locations are temporarily unavailable.')
 # Keep the connected record when the directory also lists the same address.
 def address_key(store):return re.sub(r'[^a-z0-9]','',store['address'].lower())
 connected={address_key(store) for store in stores if store.get('live_prices') and store['address']}
 stores=[store for store in stores if store.get('live_prices') or address_key(store) not in connected]
 stores.sort(key=lambda store:store['distance'] if store['distance'] is not None else float('inf'))
 return {'stores':stores,'live_prices_configured':kroger_enabled(),'warnings':warnings,'radius':radius}

def exact_price(store_id,barcode):
 products=kroger_data('/products',{'filter.locationId':store_id,'filter.productId':barcode})
 for product in products:
  if str(product.get('upc','')).lstrip('0')!=barcode.lstrip('0'):continue
  for item in product.get('items',[]):
   inventory=item.get('inventory',{}).get('stockLevel','')
   price=item.get('price',{}).get('regular')
   if inventory=='TEMPORARILY_OUT_OF_STOCK' or price is None:continue
   try:
    amount=Decimal(str(price))
    if amount.is_finite() and 0<amount<=100000:return int(amount*100)
   except InvalidOperation:continue
 return None

def quote(store_id,lines):
 prices={};failed=False;attempted=0
 for line in lines:
  product=line.get('purchase_product') or line['product']
  barcode=str(product.get('barcode',''))
  unit=line.get('purchase_unit') if line['state']=='basket' else line['unit']
  amount=line.get('purchase_qty') if line['state']=='basket' else line['quantity']
  if unit!='each' or (line.get('review') and line['state']!='basket') or not str(amount).replace('.','',1).isdigit() or not float(amount).is_integer() or not re.fullmatch(r'\d{8,14}',barcode):continue
  if attempted>=8:break
  attempted+=1
  try:
   cents=cached(('kroger-price',store_id,barcode),600,lambda:exact_price(store_id,barcode))
   if cents is not None:prices[line['id']]=cents*int(float(amount))
  except PROVIDER_ERRORS:
   failed=True
   break
 return {'prices':prices,'provider_failed':failed}


def ingredient_offers(zip_code, line, radius=15):
 from concurrent.futures import ThreadPoolExecutor
 directory=nearby(zip_code,radius)
 product=line.get('purchase_product') or line['product']
 name=product.get('name','')
 barcode=str(product.get('barcode') or '')
 exact=bool(re.fullmatch(r'\d{8,14}',barcode))
 term=re.sub(r'^\s*[\d.½¼¾/]+\s*','',name).split(',')[0][:80].strip()
 if not term:term=name[:80]
 needed=line.get('purchase_qty') if line['state']=='basket' else line.get('quantity')
 unit=line.get('purchase_unit') if line['state']=='basket' else line.get('unit')
 def offers(store):
  if not store.get('live_prices'):return dict(store,offers=[],price_status='no_feed')
  sid=store['id'].split(':',1)[1]
  def load():
   filters={'filter.locationId':sid,'filter.limit':8}
   if exact:filters['filter.productId']=barcode
   else:filters['filter.term']=term
   return kroger_data('/products',filters)
  try:products=cached(('ingredient-offers',sid,barcode if exact else term.casefold()),300,load)
  except PROVIDER_ERRORS:return dict(store,offers=[],price_status='unavailable')
  matches=[]
  for row in products:
   upc=str(row.get('upc',''))
   if not upc or exact and upc.lstrip('0')!=barcode.lstrip('0'):continue
   for item in row.get('items',[]):
    if (item.get('inventory') or {}).get('stockLevel')=='TEMPORARILY_OUT_OF_STOCK':continue
    try:
     price=Decimal(str((item.get('price') or {}).get('regular')))
     if not price.is_finite() or not 0<price<=100000:continue
    except InvalidOperation:continue
    matches.append({'barcode':upc,'product':str(row.get('description') or name)[:160],
     'size':str(item.get('size') or '')[:80],'cents':int(price*100),'exact':exact})
    break
  return dict(store,offers=matches,price_status='priced' if matches else 'no_match')
 with ThreadPoolExecutor(max_workers=6) as pool:stores=list(pool.map(offers,directory['stores']))
 return dict(directory,stores=stores,quantity=needed,unit=unit)
