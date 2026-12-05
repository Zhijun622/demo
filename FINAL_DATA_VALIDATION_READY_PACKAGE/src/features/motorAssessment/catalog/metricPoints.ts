import type {Id} from './demoScoringProfile'
export function requiredPoints(id:Id,nearLeft:boolean){
 const hip=nearLeft?23:24, shoulder=hip-12
 switch(id){
 case 'M02':case 'M04':case 'M05':case 'M18':return [27,28,29,30,31,32]
 case 'M06':return [hip,hip+2,hip+4]
 case 'M07':return [shoulder,hip,hip+2]
 case 'M09':case 'M12':return [11,12,23,24]
 case 'M08':return [shoulder,hip]
 case 'M11':case 'M15':case 'M16':return [11,12,15,16,23,24]
 case 'M14':return [shoulder,hip,shoulder+4]
 default:return [0,11,12,23,24,25,26,27,28]
 }}
