import { redis } from '../src/config/redis';

async function run() {
  console.log('Flushing Redis...');
  await redis.flushall();
  console.log('Redis flushed successfully.');
  process.exit(0);
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
