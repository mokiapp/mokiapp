const fs = require('fs');
let code = fs.readFileSync('public/app.js', 'utf8');

const regex = /function getCategoryIcon\(categoryId, imageUrl = null\) \{[\s\S]*?return icons\[categoryId\] \|\| '.*?';\n\}/;

const correctCode = \unction getCategoryIcon(categoryId, imageUrl = null) {
  if (imageUrl) {
    if (imageUrl.startsWith('/')) {
      return '<img src="' + imageUrl + '?v=10" alt="' + categoryId + '" class="category-icon-img" />';
    } else if (imageUrl.startsWith('data:image')) {
      return '<img src="' + imageUrl + '" alt="' + categoryId + '" class="category-icon-img" />';
    } else {
      const proxyUrl = '/api/proxy-image?url=' + encodeURIComponent(imageUrl);
      return '<img src="' + proxyUrl + '" alt="' + categoryId + '" class="category-icon-img" />';
    }
  }
  
  const icons = {
    'mlbb': '??',
    'pubg': '??',
    'freefire': '??',
    'standoff2': '??',
    'stars': '?',
    'premium': '??'
  };
  return icons[categoryId] || '??';
}\;

code = code.replace(regex, correctCode);
fs.writeFileSync('public/app.js', code);
console.log('Fixed app.js getCategoryIcon');
