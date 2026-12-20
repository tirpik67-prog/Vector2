export interface SampleGame {
  id: string;
  title: string;
  studio: string;
  year: string;
  genre: string;
  palette: string;
  mark: string;
  tag?: string;
}

// Visual placeholders only. No copyrighted game data or cover artwork is bundled.
export const SAMPLE_GAMES: SampleGame[] = [
  {
    id: "sample-odin-sphere",
    title: "Odin Sphere",
    studio: "Vanillaware",
    year: "2007",
    genre: "2D Action RPG",
    palette: "plum",
    mark: "OS",
    tag: "2D",
  },
  {
    id: "sample-gradius-v",
    title: "Gradius V",
    studio: "Treasure",
    year: "2004",
    genre: "Shoot 'em up",
    palette: "teal",
    mark: "GV",
    tag: "2D",
  },
  {
    id: "sample-klonoa-2",
    title: "Klonoa 2",
    studio: "Namco",
    year: "2001",
    genre: "Platformer",
    palette: "sunset",
    mark: "K2",
    tag: "2.5D",
  },
  {
    id: "sample-guilty-gear",
    title: "Guilty Gear XX",
    studio: "Arc System Works",
    year: "2002",
    genre: "Fighting",
    palette: "ember",
    mark: "GG",
    tag: "2D",
  },
  {
    id: "sample-ico",
    title: "ICO",
    studio: "Team Ico",
    year: "2001",
    genre: "Adventure",
    palette: "sand",
    mark: "I",
    tag: "Classic",
  },
  {
    id: "sample-katamari",
    title: "Katamari Damacy",
    studio: "Namco",
    year: "2004",
    genre: "Puzzle",
    palette: "violet",
    mark: "K",
    tag: "Cult classic",
  },
];
