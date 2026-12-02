const {test}=require('node:test');
const assert=require('node:assert/strict');
const search=require('../../app/web-assets/assets/recipe-search.js');

test('recipe search combines operators, phrases, accents and ingredient matches',()=>{
 const recipe={name:'Creamy soup',ingredients:['Chicken breast','Button mushrooms','Crème fraîche'],
  instructions:['Fold in the sauce.'],description:'Serve with tofu if desired.'};
 const matches=query=>search.matches(recipe,search.parse(query));
 assert.equal(matches('chicken AND mushroom'),true);
 assert.equal(matches('chicken AND tofu'),false);
 assert.equal(matches('ham AND mushroom'),false);
 assert.equal(matches('tofu AND mushroom OR "creme fraiche"'),true);
 assert.equal(matches('fold creme -peanuts'),true);
 assert.equal(matches('"button mushroom" -chicken'),false);
});
test('recipe sources include unused providers with their logo and original recipe visibility',()=>{
 const created={source_provider:'created'};
 assert.equal(search.origin({...created,visibility:'personal'}).id,'user');
 assert.equal(search.origin({...created,visibility:'household'}).id,'family');
 assert.equal(search.origin({id:'builtin-soup'}).id,'system');
 const sources=search.sourceOptions([{attribution:{name:'recipes.example.org'}}],[{id:'pepperplate',name:'Pepperplate'}]);
 assert.equal(sources.find(source=>source.name==='Pepperplate').logo,'/web-assets/assets/recipe-source-pepperplate.png');
 assert.ok(sources.some(source=>source.name==='recipes.example.org'));
});
