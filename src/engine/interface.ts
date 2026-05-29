import type {
  DeviceProfile,
  NetworkProfile,
  A11yIssue,
  UISnapshot,
  PageSnapshot,
} from '../types.js';

export interface IBrowserEngine {
  launch(
    device: DeviceProfile,
    network?: NetworkProfile,
    headless?: boolean,
    disableCors?: boolean,
  ): Promise<void>;
  navigate(url: string): Promise<void>;
  click(target: string): Promise<void>;
  fill(target: string, value: string): Promise<void>;
  hover(target: string): Promise<void>;
  scroll(target?: string): Promise<void>;
  select(target: string, value: string): Promise<void>;
  waitFor(condition: string): Promise<void>;
  press(key: string): Promise<void>;
  screenshot(name?: string): Promise<Buffer>;
  screenshotForEval(): Promise<{ buffer: Buffer; mediaType: 'image/jpeg' }>;
  getPageSource(): Promise<string>;
  getPageUrl(): string;
  getAriaSnapshot(): Promise<UISnapshot>;
  getPageSnapshot(): Promise<PageSnapshot>;
  runA11yCheck(): Promise<A11yIssue[]>;
  close(): Promise<void>;
}
