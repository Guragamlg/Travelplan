export type FxRate={rate:number;date:string|null;source:string;fallback:boolean};
export const fallbackRate:FxRate={rate:2.4172,date:null,source:'Offline estimate',fallback:true};
export function validRate(value:unknown):value is FxRate{
  if(!value||typeof value!=='object')return false;
  const v=value as Partial<FxRate>;
  return typeof v.rate==='number'&&Number.isFinite(v.rate)&&v.rate>0&&v.rate<100&&typeof v.source==='string'&&(v.date===null||typeof v.date==='string')&&typeof v.fallback==='boolean';
}
export function audToAed(amount:number,rate:number,markup=false){return amount*rate*(markup?1.035:1);}
export function aedToAud(amount:number,rate:number,markup=false){return amount/(rate*(markup?1.035:1));}
