#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

function adb(args, allowFail = false) {
  try {
    return execFileSync('adb', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  } catch (err) {
    if (allowFail) return '';
    throw err;
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
  const failuresDir = path.resolve('appium-tests', 'reports', 'failures');
  fs.mkdirSync(failuresDir, { recursive: true });

  console.log('Waiting for Android adb device, sys.boot_completed, dev.bootcomplete, and PackageManager...');
  adb(['wait-for-device']);

  const deadline = Date.now() + 180000;
  let ready = false;
  while (Date.now() < deadline) {
    const sysBoot = adb(['shell', 'getprop', 'sys.boot_completed'], true);
    const devBoot = adb(['shell', 'getprop', 'dev.bootcomplete'], true);
    const pmPath = adb(['shell', 'pm', 'path', 'android'], true);
    if (sysBoot === '1' && devBoot === '1' && pmPath.includes('package:')) {
      ready = true;
      break;
    }
    await sleep(2000);
  }

  if (!ready) {
    const bootLog = adb(['logcat', '-d', '-t', '250'], true);
    fs.writeFileSync(path.join(failuresDir, 'boot_logcat.txt'), bootLog || 'No logcat output captured', 'utf8');
    throw new Error('Android emulator boot readiness timed out after 180s');
  }

  adb(['shell', 'settings', 'put', 'global', 'window_animation_scale', '0'], true);
  adb(['shell', 'settings', 'put', 'global', 'transition_animation_scale', '0'], true);
  adb(['shell', 'settings', 'put', 'global', 'animator_duration_scale', '0'], true);
  adb(['shell', 'wm', 'dismiss-keyguard'], true);
  adb(['shell', 'input', 'keyevent', 'KEYCODE_WAKEUP'], true);
  adb(['shell', 'input', 'keyevent', 'KEYCODE_HOME'], true);

  // Settle and verify no cold-boot "Application Not Responding" dialog is holding focus
  const uiDeadline = Date.now() + 60000;
  for (let i = 0; Date.now() < uiDeadline; i += 1) {
    await sleep(3000);
    const focus = adb(['shell', 'dumpsys', 'window', 'windows'], true);
    if (!/Application Not Responding/i.test(focus)) {
      break;
    }
    console.warn(`[wait-emulator-ready] System ANR window still active post-boot (attempt ${i + 1}); waiting for system_server settle...`);
    adb(['shell', 'input', 'keyevent', 'KEYCODE_BACK'], true);
  }
  console.log('Android emulator is booted and PackageManager is ready.');
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
