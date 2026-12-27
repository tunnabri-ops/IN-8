#!/usr/bin/env node
'use strict';

const { main } = require('../src/cli');

main().then((code) => {
  if (code) process.exitCode = code;
}).catch((err) => {
  console.error(err.message);
  process.exitCode = 1;
});
