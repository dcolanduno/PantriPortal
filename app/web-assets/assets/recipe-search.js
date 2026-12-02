(function (root, factory) {
 const search = factory();
 if (typeof module === 'object' && module.exports) module.exports = search;
 else root.PantryRecipeSearch = search;
})(globalThis, function () {
 'use strict';
 const origins = [
  {id:'system', name:'System Created'},
  {id:'user', name:'User Created'},
  {id:'family', name:'Family Created'},
  {id:'other', name:'Other imports'},
 ];
 function origin(recipe) {
  if (String(recipe.id).startsWith('builtin-')) return origins[0];
  if (recipe.source_provider === 'created' || recipe.guided)
   return recipe.visibility === 'household' ? origins[2] : origins[1];
  if (recipe.attribution?.name)
   return {id:'provider:'+recipe.attribution.name, ...recipe.attribution};
  return origins[3];
 }
 function sourceOptions(recipes, providers) {
  const options = new Map();
  for (const provider of providers) {
   if (provider.id === 'other') continue;
   const id = 'provider:'+provider.name;
   options.set(id, {id, name:provider.name, logo:provider.logo || '/web-assets/assets/recipe-source-'+provider.id+'.png'});
  }
  for (const recipe of recipes) {
   const source = origin(recipe);
   if (!options.has(source.id) && source.id.startsWith('provider:')) options.set(source.id, source);
  }
  return [...origins, ...[...options.values()].sort((a,b)=>a.name.localeCompare(b.name))];
 }
 function normalize(value) {
  return String(value ?? '').toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
 }
 function parse(query) {
  const groups = [[]];
  for (const token of String(query).match(/-?"[^"]*"|\S+/g) || []) {
   if (token === 'OR') groups.push([]);
   else groups[groups.length-1].push(token);
  }
  return groups.map(tokens => {
   return {
    ingredientsOnly: tokens.includes('AND'),
    terms: tokens.filter(token => token !== 'AND').map(token => ({
     exclude: token.startsWith('-'), text: normalize(token),
    })).filter(term => term.text),
   };
  }).filter(group => group.terms.length);
 }
 function matches(recipe, groups) {
  if (!groups.length) return true;
  const values = value => Array.isArray(value) ? value : value ? [value] : [];
  const ingredients = values(recipe.ingredients).map(normalize);
  const text = normalize([recipe.name,recipe.description,recipe.author,recipe.owner,recipe.category,
   recipe.cuisine,recipe.keywords,recipe.source,recipe.notes,origin(recipe).name,
   ...values(recipe.ingredients),...values(recipe.instructions)].join(' '));
  return groups.some(group => group.terms.every(({text:term,exclude}) => {
   const found = group.ingredientsOnly
    ? ingredients.some(line => [' ','s ','es '].some(ending => (' '+line+' ').includes(' '+term+ending)))
    : text.includes(term);
   return found !== exclude;
  }));
 }
 return {origin, sourceOptions, parse, matches};
});
