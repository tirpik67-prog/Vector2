/// <reference types="vite/client" />

interface DesktopGame {
  id: string;
  name: string;
  extension: string;
  missing: boolean;
}

interface Window {
  desktop?: {
    player: (pick?: boolean) => Promise<string>;
    add: () => Promise<DesktopGame[]>;
    library: () => Promise<DesktopGame[]>;
    launch: (id: string) => Promise<boolean>;
    elf: (id: string) => Promise<ArrayBuffer>;
  };
}
