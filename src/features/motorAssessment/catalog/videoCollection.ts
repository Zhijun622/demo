import type { Id } from './demoScoringProfile'

export const videoCollection = [
  {id:'V01', name:'侧面直线行走', metrics:['M01','M02','M03','M04','M05','M06','M07','M08','M10'],
    guide:'手机水平固定在路线侧面，人物沿画面水平方向直走。拍到全身、双脚、连续交替落脚。测 M01 时两条实测 10 米线也必须同框。跟拍、脚被挡住或中途转弯的片段须重选。'},
  {id:'V02', name:'正面直线行走', metrics:['M09'],
    guide:'正面固定机位，人物朝镜头沿中线直走，头、肩、髋和双腿持续可见。保留窄深度标定区间。'},
  {id:'V03', name:'双上肢触及动作序列', metrics:['M11','M15','M16'],
    guide:'正面固定机位，让双肩、肘、腕与目标全程同框。依次拍左右手分别触及、交替触及、同提示双手启动，动作段之间留短暂停顿。'},
  {id:'V04', name:'正面静态站立', metrics:['M12','M13'],
    guide:'固定正面机位，拍摄头到脚、脚下地面和获准使用的支撑。保留基线、站稳和结束事件。'},
  {id:'V05', name:'侧面坐位前伸', metrics:['M14'],
    guide:'侧面固定机位，拍清近侧肩、肘、腕、躯干、髋和座椅。录入静止起点、前伸及结束。'},
  {id:'V06', name:'TUG 功能移动', metrics:['M17','M18'],
    guide:'固定广角覆盖座椅、行走路线和转身标志。保留起立、直走、完整转向和坐回。复核转身时必须看清方向、双脚和站稳，视角不足则该项不出值。'},
  {id:'V07', name:'绕障碍物行走', metrics:['M19'],
    guide:'正面固定广角，完整拍摄起终线、软障碍、人物及辅具。接触或分离被遮挡时无法核对计数。'},
  {id:'V08', name:'红绿灯反应', metrics:['M20'],
    guide:'正面偏侧固定机位，刺激、手和实体按键同框。保留连续试次及无响应过程，优先 60 FPS。'},
] as const satisfies readonly {id:string; name:string; metrics:readonly Id[]; guide:string}[]

export type VideoGroup = typeof videoCollection[number]
export function groupFor(metric: Id) {
  return videoCollection.find(group => (group.metrics as readonly Id[]).includes(metric))!
}
export function slotKey(cycle: string, phase: string, group: VideoGroup['id']) {
  return [cycle,phase,group].join(':')
}
export function currentVideoRow(row: {metric: Id; phase:string; videoId?:string}, cycle: string, latest: Record<string,string>) {
  const id = latest[slotKey(cycle,row.phase,groupFor(row.metric).id)]
  return !id || row.videoId === id
}

