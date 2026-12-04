import type { CameraLandmark } from '../../../services/pose/rawPoseCapture'
import { jointVisible } from '../videoAnalysis/videoQualityChecker'

export interface RgbFrameEvidence {
  brightness:number
  contrast:number
  sharpness:number
  bodyBoxWidthPx:number|null
  bodyBoxHeightPx:number|null
  bodyCropped:boolean|null
  frameDifference:number|null
}

export interface RgbExtractionResult { evidence:RgbFrameEvidence; grayscale:Uint8Array }

/** Lightweight local RGB evidence. It never leaves the browser and is not used to synthesize pose points. */
export function extractRgbFrameEvidence(context:CanvasRenderingContext2D,canvas:HTMLCanvasElement,
  points:readonly (CameraLandmark|null)[],sourceWidth:number,sourceHeight:number,previous?:Uint8Array):RgbExtractionResult{
  const pixels=context.getImageData(0,0,canvas.width,canvas.height).data,gray=new Uint8Array(canvas.width*canvas.height)
  let sum=0
  for(let index=0,pixel=0;index<pixels.length;index+=4,pixel++){
    const value=Math.round(.299*pixels[index]+.587*pixels[index+1]+.114*pixels[index+2]);gray[pixel]=value;sum+=value
  }
  const brightness=sum/gray.length
  const contrast=Math.sqrt(gray.reduce((total,value)=>total+(value-brightness)**2,0)/gray.length)
  let laplace=0,count=0
  for(let y=1;y<canvas.height-1;y++)for(let x=1;x<canvas.width-1;x++){
    const i=y*canvas.width+x,value=4*gray[i]-gray[i-1]-gray[i+1]-gray[i-canvas.width]-gray[i+canvas.width]
    laplace+=value*value;count++
  }
  const visible=points.filter((value):value is CameraLandmark=>jointVisible(value))
  const xs=visible.map(value=>value.x),ys=visible.map(value=>value.y)
  const bodyBoxWidthPx=visible.length?Math.max(...xs)*sourceWidth-Math.min(...xs)*sourceWidth:null
  const bodyBoxHeightPx=visible.length?Math.max(...ys)*sourceHeight-Math.min(...ys)*sourceHeight:null
  const margin=.015,bodyCropped=visible.length?Math.min(...xs)<=margin||Math.max(...xs)>=1-margin||Math.min(...ys)<=margin||Math.max(...ys)>=1-margin:null
  const frameDifference=previous&&previous.length===gray.length?gray.reduce((total,value,index)=>total+Math.abs(value-previous[index]),0)/gray.length:null
  return {evidence:{brightness,contrast,sharpness:count?laplace/count:0,bodyBoxWidthPx,bodyBoxHeightPx,bodyCropped,frameDifference},grayscale:gray}
}
