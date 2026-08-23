export {}

declare global {
  interface Window {
    bidgenDesktop?: {
      readonly isDesktop: true
      readonly platform: string
      readonly versions: {
        readonly chrome: string
        readonly electron: string
      }
    }
  }
}
