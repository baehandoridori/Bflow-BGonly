/**
 * wet 는 비 · 뇌우, storm 은 뇌우만(더 세찬 비 · 잦은 번개), fog 는 안개(0 · 1), fall 은 내리는 것(0 없음 · 1 꽃잎 · 2 낙엽).
 */
export type TerraceTone={rise:number;set:number;m:number;n:number;wet:boolean;snow:boolean;over:number;dusk:number;sky:string[];l:number;tint:(base:string,strength?:number)=>string;storm:boolean;fog:number;fall:0|1|2};

export function districtLight(minutes:number,weather:string,month:number):TerraceTone;
