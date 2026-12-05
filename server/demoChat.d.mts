/**
 * Type surface for the demo chat gateway plugin consumed by vite.config.ts.
 */
export interface ShadowTalkDemoChatPlugin {
  name: string;
  configureServer: (server: unknown) => void;
  configurePreviewServer: (server: unknown) => void;
}
export declare const shadowTalkDemoChatPlugin: ShadowTalkDemoChatPlugin;
export default shadowTalkDemoChatPlugin;
