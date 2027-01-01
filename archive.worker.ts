import {archive} from './archive.ts';
self.onmessage=async()=>{
  try{
    const response=await fetch('/api/history-lab',{cache:'no-store'});
    const data=await response.json();
    if(!response.ok)throw Error(data.detail||'Arsip tidak tersedia');
    self.postMessage({report:archive(data)});
  }catch(e){self.postMessage({error:String(e)})}
};
