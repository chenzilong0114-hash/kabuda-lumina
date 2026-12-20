import { contextBridge } from 'electron';

contextBridge.exposeInMainWorld('kabudaDesktop', {
  isDesktop: true,
  platform: process.platform,
  arch: process.arch,
});
