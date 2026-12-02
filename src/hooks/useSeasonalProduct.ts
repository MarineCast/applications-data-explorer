import { useEffect, useState } from 'react';
import { fetchSeasonal } from '../data/seasonal';

export default function useProduct<T>(path: string | null, retry: number, load = fetchSeasonal<T>) {
  const [result,setResult]=useState<{key:string;data?:T;error?:string}|null>(null);
  const key=`${path}:${retry}`;
  useEffect(()=>{
    if(!path)return;
    const controller=new AbortController();
    load(path,controller.signal).then(data=>{if(!controller.signal.aborted)setResult({key,data});}).catch(e=>{if(!controller.signal.aborted)setResult({key,error:String(e.message)});});
    return ()=>controller.abort();
  },[path,key,load]);
  return result?.key===key?{...result,previous:result.data}:{key,previous:result?.data};
}
