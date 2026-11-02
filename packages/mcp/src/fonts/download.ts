import type { FontPick, FontRecord } from "@design-agent/rules";

export interface DownloadFontOptions {
  subsets: string[];
}

export interface DownloadFontResult {
  files: FontPick["files"];
  licenseFile: string;
}

export type DownloadFonts = (
  record: FontRecord,
  destDir: string,
  options: DownloadFontOptions
) => Promise<DownloadFontResult>;

export const downloadFontFamily: DownloadFonts = async (record) => {
  throw new Error(
    `FONT_DOWNLOAD_UNAVAILABLE: font downloading is not implemented yet (requested "${record.id}").`
  );
};
