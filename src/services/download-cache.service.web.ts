export class DownloadCacheService {
  async clearLocalCache(): Promise<number> {
    return 0;
  }
}

export const downloadCacheService = new DownloadCacheService();
