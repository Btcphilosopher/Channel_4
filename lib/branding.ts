export interface BrandConfig {
  brandName: string;
  shortMark: string;
  myListLabel: string;
  footerNotice: string;
  liveChannelName: string;
  liveDemoLabel: string;
  defaultTerritory: string;
}

export const DEFAULT_BRAND_CONFIG: BrandConfig = {
  brandName: 'Channel 4',
  shortMark: '4',
  myListLabel: 'My4',
  footerNotice: 'Independent design concept · Illustrative programmes',
  liveChannelName: 'Channel 4',
  liveDemoLabel: 'Demo broadcast',
  defaultTerritory: 'GB',
};
