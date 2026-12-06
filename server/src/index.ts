import { createApp } from './app';
import { config } from './config';
import { seedUsers, staffLoginEnabled } from './auth/users';

seedUsers();
createApp().listen(config.port, () => {
  console.log(`[api] listening on http://localhost:${config.port}`);
  console.log(`[api] staff login ${staffLoginEnabled() ? 'enabled (demo accounts)' : 'disabled (set DEMO_STAFF_PASSWORD)'}`);
});
