'use strict';
// Keep checking for turns while the browser allows a background page to run.
setInterval(()=>self.postMessage('tick'),5000);
