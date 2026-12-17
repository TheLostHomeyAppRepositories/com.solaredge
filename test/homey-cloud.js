/*
Copyright 2026, Robin de Gruijter (rmdegruijter@gmail.com)

This file is part of com.solaredge.

com.solaredge is free software: you can redistribute it and/or modify
it under the terms of the GNU General Public License as published by
the Free Software Foundation, either version 3 of the License, or
(at your option) any later version.

com.solaredge is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
GNU General Public License for more details.

You should have received a copy of the GNU General Public License
along with com.solaredge.  If not, see <http://www.gnu.org/licenses/>.
*/

'use strict';

/*
 * On Homey Cloud (SolarEdge blocks it): no pairing, devices unavailable, one timeline note.
 */

const path = require('node:path');
const { manifest, loadDriver } = require('./harness');
const SolarEdgeApp = require('../app');

const ROOT = path.join(__dirname, '..');
const en = require('../locales/en.json');

const failures = [];
const check = (condition, message) => {
  if (!condition) failures.push(message);
};

const run = async () => {
  // pairing: the login refuses before any request
  const driver = loadDriver('inverter');
  driver.homey = { ...driver.homey, platform: 'cloud' };
  const handlers = {};
  driver.onPair({
    setHandler(name, handler) {
      handlers[name] = handler; return this;
    },
  });
  const login = await handlers.login({ username: 'user@example.com', password: 'secret' }).then(() => null, (error) => error);
  check(login?.message === en.cloudEnd, `pairing: login gave ${login?.message}`);

  // a paired device: unavailable with the reason, no client, settings refused
  const DeviceClass = require(path.join(ROOT, 'drivers', 'inverter', 'device.js')); // eslint-disable-line import/no-dynamic-require, global-require
  const driverManifest = manifest.drivers.find((item) => item.id === 'inverter');
  const device = new DeviceClass({ driverManifest, data: { id: 'inverter-0', siteId: 1 }, settings: { username: 'user@example.com', password: 'secret', poll_interval: 10 } });
  device.homey = { ...device.homey, platform: 'cloud', app: { getClient: () => failures.push('device: connected on Homey Cloud') } };
  device.getStore = () => device.store;
  device.loggableSettings = () => ({});
  await device.onInit();
  check(!device.getAvailable() && device.unavailableMessage === en.cloudEnd, `device: available ${device.getAvailable()}, message ${device.unavailableMessage}`);
  check(!device.client, 'device: has a client');
  const settings = await device.onSettings({ oldSettings: {}, newSettings: {}, changedKeys: ['password'] }).then(() => null, (error) => error);
  check(settings?.message === en.cloudEnd, `device: settings gave ${settings?.message}`);

  // the app: one timeline note, not again after a restart
  const notes = [];
  const app = new SolarEdgeApp();
  app.homey = {
    platform: 'cloud', settings: new Map(), __: (key) => en[key], notifications: { createNotification: async (note) => notes.push(note) },
  };
  app.homey.settings.get = (key) => Map.prototype.get.call(app.homey.settings, key) ?? null;
  app.notifyCloudEnd();
  await new Promise(setImmediate);
  app.notifyCloudEnd();
  await new Promise(setImmediate);
  check(notes.length === 1 && notes[0].excerpt === en.cloudEnd, `app: notes ${JSON.stringify(notes)}`);
};

run().then(() => {
  if (failures.length) {
    console.log(`FAIL - homey cloud:\n  ${failures.join('\n  ')}`);
    process.exit(1);
  }
  console.log('OK - homey cloud: no pairing, devices unavailable, one timeline note');
}, (error) => {
  console.log('FAIL - homey cloud:', error);
  process.exit(1);
});
