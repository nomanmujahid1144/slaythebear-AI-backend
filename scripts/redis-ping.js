const Redis = require('ioredis');
const redis = new Redis('redis://127.0.0.1:6379');
console.log('Connecting to Redis...');
redis.ping().then(res => {
  console.log('Redis ping response:', res);
  process.exit(0);
}).catch(err => {
  console.error('Redis error:', err);
  process.exit(1);
});
