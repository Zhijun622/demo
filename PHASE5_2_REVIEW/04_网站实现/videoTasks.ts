import type { MotorMetricId, MotorTaskId } from '../../../types/motorAssessment'
import type { CaptureTaskId } from '../tasks/captureTasks'

const common = ['用支架固定手机，尽量横屏拍摄。', '光线充足、避免逆光；背景简单，画面中只保留必要人员。', '使用原速视频，关闭美颜、滤镜和慢动作，保留完整过程。']

export const videoTasks = {
  walk_10m: {
    id: 'M01', name: '10 米步行速度', unit: '米/秒', angle: '侧面', view: 'side',
    purpose: '记录走完实测 10 米所用的时间。',
    action: '沿直线从起点走到终点，按舒适速度行走，以躯干参考通过两条实测线计时。',
    position: '手机放在路线中段的侧面，离路线足够远，让起点、终点和人全程进入同一画面。',
    body: '拍到头、双肩、躯干、髋、膝、脚踝和双脚。两条计时线要清楚。',
    pitfalls: '避免跟拍、局部取景、剪辑和变速。装不下整段路线时，重新布置机位。',
    checklist: ['已经用卷尺测量两线之间的 10 米。', '两条标记线及全程全身清楚可见，机位固定。', ...common],
    minDuration: 2,
  },
  stand_quiet: {
    id: 'M13', name: '站立保持时间', unit: '秒', angle: '正面', view: 'front',
    purpose: '记录所选姿势和支撑条件下的站立时长。',
    action: '面向手机舒适站立，保留进入姿势、保持及结束的过程。按审核要求使用支撑。',
    position: '手机固定在正前方并保持水平，避免俯拍和仰拍。',
    body: '头、双肩、髋、膝、踝、双脚和脚下地面都要进画面。',
    pitfalls: '避免裁掉脚、他人遮挡和未经确认的站姿。只做专业人员已审核的任务。',
    checklist: ['站稳至结束的全过程可见。', '双脚、地面和实际使用的辅具或支撑可见。', ...common],
    minDuration: 1,
  },
  seated_go_no_go: {
    id: 'M20', name: '红绿灯反应', unit: '毫秒', angle: '正面偏侧 30–45°', view: 'front_oblique',
    purpose: '从同一视频估计绿灯出现到约定按键的时间。',
    action: '舒适坐好。看到绿灯按一次，看到红灯等一等。建议录到至少两次绿色刺激及红灯。',
    position: '手机固定在正面偏侧 30–45°，避免屏幕反光。优先使用 60 FPS。',
    body: '同屏拍到红绿刺激区域、响应手和实体按钮或可观察的按键装置。',
    pitfalls: '避免只拍屏幕或只拍手。屏幕变化与按键必须同时清晰可见，不能剪辑或变速。',
    checklist: ['同一画面清楚显示刺激、响应手和按钮。', '红绿变化可辨认，按钮位置固定。', ...common],
    minDuration: 1,
  },
} as const
export type VideoView = typeof videoTasks[CaptureTaskId]['view']

export const metricCards: readonly [MotorMetricId, string, MotorTaskId, string][] = [
  ['M01', '10 米步行速度', 'walk_10m', '侧面'], ['M02', '步频', 'walk_side', '侧面'],
  ['M03', '平均步长', 'walk_side', '侧面'], ['M04', '步时变异系数', 'walk_side', '侧面'],
  ['M05', '左右步时不对称指数', 'walk_side', '侧面'], ['M06', '膝关节屈伸活动范围', 'walk_side', '侧面'],
  ['M07', '髋关节屈伸活动范围', 'walk_side', '侧面'], ['M08', '躯干前倾角', 'walk_side', '侧面'],
  ['M09', '躯干侧向摆动幅度', 'walk_front', '正面'], ['M10', '足部离地高度代理值', 'walk_side', '侧面'],
  ['M11', '双侧上肢触及范围不对称性', 'seated_reach_bilateral', '正面'],
  ['M12', '静态站立摆动幅度', 'stand_quiet', '正面'], ['M13', '站立保持时间', 'stand_quiet', '正面'],
  ['M14', '功能性前伸距离比', 'seated_reach_forward', '侧面'],
  ['M15', '双手交替触及节律变异', 'seated_touch_alternating', '正面'],
  ['M16', '双手协同启动时间差', 'seated_touch_bimanual', '正面'],
  ['M17', 'TUG 总时间', 'tug', '侧面'], ['M18', '转身时间与步数', 'turn_180', '正面'],
  ['M19', '绕障完成时间与碰撞次数', 'obstacle_course', '正面'],
  ['M20', '红绿灯反应', 'seated_go_no_go', '正面偏侧 30–45°'],
]

export const plannedActions: Readonly<Partial<Record<MotorTaskId, string>>> = {
  walk_side: '拍摄完整的连续直线步行段。',
  walk_front: '拍摄朝向手机的直线步行段。',
  seated_reach_bilateral: '记录左右手分别触及目标的过程。',
  stand_quiet: '记录双脚位置和支撑条件稳定的站立过程。',
  seated_reach_forward: '记录坐位向前触及目标的过程。',
  seated_touch_alternating: '记录双手按提示交替触及目标的过程。',
  seated_touch_bimanual: '记录双手从静止位置随提示启动的过程。',
  tug: '记录起立、往返步行和坐回椅面的全过程。',
  turn_180: '记录从起始站位进入转身并完成转向的过程。',
  obstacle_course: '记录通过设定障碍路线的全过程。',
}
