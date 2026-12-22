/** Personal rendering preference. Never part of the shared simulation or its revision. */
export const tankThemes = [
  { id:'lagoon', label:'햇살 산호초' },
  { id:'forest', label:'해초 숲' },
  { id:'abyss', label:'해파리 심해' },
  { id:'ruins', label:'잠긴 유적' },
] as const;
export type TankTheme = typeof tankThemes[number]['id'];
export const DEFAULT_TANK_THEME = tankThemes[0].id;
const key = (userId:string) => 'bflow.habitat.theme.v1.' + userId;

export function readTankTheme(userId:string):TankTheme {
  try {
    const value = localStorage.getItem(key(userId));
    return tankThemes.find(theme => theme.id === value)?.id ?? DEFAULT_TANK_THEME;
  } catch {
    return DEFAULT_TANK_THEME;
  }
}

export function saveTankTheme(userId:string, theme:TankTheme) {
  try {
    localStorage.setItem(key(userId),theme);
    return true;
  } catch {
    return false;
  }
}
