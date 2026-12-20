// Makes the key pair that push notifications need, and prints the three lines to put
// in .env. Run it once with `npm run push:keys`.
//
// Keep the same keys for the life of the site: every device that turned notifications
// on is tied to them, and with new keys each person has to turn notifications on again.
import { getEnv, loadDotEnvFile } from '../src/config/env.js';
import { newVapidKeys } from '../src/lib/push/pusher.js';

loadDotEnvFile();
const { publicKey, privateKey } = newVapidKeys();
const contact = getEnv().ADMIN_EMAIL ?? 'you@example.com';

console.log('Add these three lines to .env, then start the API again:\n');
console.log(`VAPID_PUBLIC_KEY=${publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${privateKey}`);
console.log(`VAPID_SUBJECT=mailto:${contact}`);
console.log(
  '\nThe private key is a secret, like JWT_ACCESS_SECRET. The subject is where a push ' +
    'service would write to about this server: use an address you read.',
);
