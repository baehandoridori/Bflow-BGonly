export type TerraceTone={rise:number;set:number;m:number;n:number;wet:boolean;snow:boolean;over:number;dusk:number;sky:string[];l:number;tint:(base:string,strength?:number)=>string};
export function makeDistrict():{draw:(minutes:number,weather:string,month:number)=>{tone:TerraceTone;canvas:HTMLCanvasElement}};

export function districtLight(minutes:number,weather:string,month:number):TerraceTone;
