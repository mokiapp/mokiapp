import axios from 'axios';
import { resellerClient } from './src/services/resellerClient.js';

const config = resellerClient.getConfig('pubg');
const keys = ['pubg-mobile', 'pubg-mobile-buykos', 'standoff2-buydon', 'blood-strike'];

const results = await Promise.all(keys.map(k =>
  axios.get(config.baseUrl.replace(/\/$/, '') + '/games/' + k + '/products', {
    headers: { 'X-API-Key': config.apiKey }
  }).then(r => ({ key: k, count: r.data.products?.length }))
   .catch(e => ({ key: k, err: e?.response?.data?.detail || e.message }))
));
console.log(JSON.stringify(results, null, 2));
process.exit(0);
