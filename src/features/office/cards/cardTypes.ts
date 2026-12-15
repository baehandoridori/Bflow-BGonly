export type CardId = 'gang' | 'regicide';
export interface CardBase<I extends CardId> {
  id:I;
  players:number;
  seed:number;
  /** -1이면 여러 사람이 순서에 관계없이 행동할 수 있다. */
  turn:number;
  ply:number;
  /** 협동 게임이므로 빈 배열은 전원 패배다. */
  winners:number[]|null;
  message:string;
}
export interface CardProps<T> {
  state:T;
  seat:number;
  names:string[];
  play:(code:number)=>void;
}
