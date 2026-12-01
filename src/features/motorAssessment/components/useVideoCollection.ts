import { useEffect, useRef, useState } from 'react'
import { openVideo, validateVideoFile } from '../videoAnalysis/videoDecoder'
import type { LocalVideo } from './VideoUploadPanel'

const storageKey = 'rehab_motor_video_slots_v1'
export function readVideoSlots(): Record<string,string> {
  try { return JSON.parse(localStorage.getItem(storageKey) ?? '{}') ?? {} } catch { return {} }
}
export function useVideoCollection() {
  const [files,setFiles]=useState<Record<string,LocalVideo>>({})
  const [latest,setLatest]=useState(readVideoSlots)
  const [messages,setMessages]=useState<Record<string,string>>({})
  const [pending,setPending]=useState<Record<string,boolean>>({})
  const urls=useRef(new Map<string,string>())
  const controllers=useRef(new Map<string,AbortController>())

  useEffect(()=>{
    const release=()=>{
      for(const controller of controllers.current.values())controller.abort()
      controllers.current.clear()
      for(const url of urls.current.values())URL.revokeObjectURL(url)
      urls.current.clear()
      setFiles({})
      setPending({})
    }
    window.addEventListener('pagehide',release)
    return ()=>{window.removeEventListener('pagehide',release);release()}
  },[])

  async function choose(key:string,file:File,metrics:readonly string[],track:boolean) {
    if(controllers.current.has(key))return
    if(urls.current.has(key)&&!window.confirm('更换本阶段的共享视频？受影响指标：'+metrics.join('、')+'。已有摘要会保留在历史中。'))return
    const controller=new AbortController()
    controllers.current.set(key,controller)
    setPending(state=>({...state,[key]:true}))
    let url=''
    try{
      validateVideoFile(file)
      url=URL.createObjectURL(file)
      const decoder=await openVideo(file,url,controller.signal)
      const metadata=decoder.metadata
      decoder.close()
      controller.signal.throwIfAborted()
      const id=crypto.randomUUID()
      if(track){
        const next={...readVideoSlots(),[key]:id}
        localStorage.setItem(storageKey,JSON.stringify(next))
        setLatest(next)
      }
      const previous=urls.current.get(key)
      if(previous)URL.revokeObjectURL(previous)
      urls.current.set(key,url)
      const video = {id,file,url,metadata}
      setFiles(state=>({...state,[key]:video}))
      setMessages(state=>({...state,[key]:'已读取本地视频。请核对画面和实际拍摄条件。'}))
      url=''
    }catch(error){
      if(!controller.signal.aborted)setMessages(state=>({...state,[key]:error instanceof Error?error.message:'无法打开视频。'}))
    }finally{
      if(url)URL.revokeObjectURL(url)
      if(controllers.current.get(key)===controller){
        controllers.current.delete(key)
        setPending(state=>({...state,[key]:false}))
      }
    }
  }
  return {files,latest,messages,pending,choose}
}

