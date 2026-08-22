const fs = require('fs');
const code = fs.readFileSync('public/app.js', 'utf8');

let inString = false;
let stringChar = '';
let inSingleComment = false;
let inMultiComment = false;
let escape = false;
let stack = [];

for (let i = 0; i < code.length; i++) {
  let c = code[i];
  
  if (inSingleComment) {
    if (c === '\n') inSingleComment = false;
    continue;
  }
  if (inMultiComment) {
    if (c === '*' && code[i+1] === '/') {
      inMultiComment = false;
      i++;
    }
    continue;
  }
  if (inString) {
    if (escape) { escape = false; continue; }
    if (c === '\\') { escape = true; continue; }
    if (c === stringChar) { inString = false; }
    continue;
  }
  
  if (c === '/' && code[i+1] === '/') { inSingleComment = true; i++; continue; }
  if (c === '/' && code[i+1] === '*') { inMultiComment = true; i++; continue; }
  
  if (c === "'" || c === '"' || c === '') {
    inString = true;
    stringChar = c;
    continue;
  }
  
  if (c === '{') {
    let line = code.substring(0, i).split('\n').length;
    stack.push(line);
  } else if (c === '}') {
    stack.pop();
  }
}
console.log('Unclosed { lines:', stack);
