/** Phone Agent GUI dictionaries. */

/** Simplified Chinese dictionary and key source of truth. */
export const zh = {
  'view.phone': '移动端',
  'device.label': '设备',
  'device.refresh': '刷新设备',
  'device.connect': '连接',
  'device.address': '无线 ADB 地址',
  'device.none': '未发现设备',
  'status.device': '已连接',
  'status.offline': '离线',
  'status.unauthorized': '未授权',
  'screen.empty': '选择已连接设备后查看画面',
  'screen.refresh': '手动截图',
  'task.label': '任务',
  'task.placeholder': '例如：打开设置并进入 Wi-Fi 页面',
  'action.start': '开始',
  'action.pause': '暂停',
  'action.resume': '继续',
  'action.stop': '停止',
  'steps.title': 'Agent 步骤',
  'steps.empty': '任务开始后，这里会显示动作、验证结果和错误。',
  'steps.changed': '画面有变化',
  'steps.unchanged': '画面无变化',
  'steps.success': '已验证',
  'steps.failed': '验证失败',
  'approval.shared': '高风险动作会在 Harness 的标准审批界面中等待确认。',
  'error.taskRequired': '请输入任务。',
  'error.deviceRequired': '请选择已连接设备。',
} satisfies Record<string, string>

/** Phone Agent locale key union. */
export type PhoneAgentKey = keyof typeof zh

/** English dictionary checked against the Chinese key set. */
export const en = {
  'view.phone': 'Mobile',
  'device.label': 'Device',
  'device.refresh': 'Refresh devices',
  'device.connect': 'Connect',
  'device.address': 'Wireless ADB address',
  'device.none': 'No devices found',
  'status.device': 'Connected',
  'status.offline': 'Offline',
  'status.unauthorized': 'Unauthorized',
  'screen.empty': 'Select a connected device to view its screen',
  'screen.refresh': 'Manual screenshot',
  'task.label': 'Task',
  'task.placeholder': 'For example: open Settings and enter the Wi-Fi page',
  'action.start': 'Start',
  'action.pause': 'Pause',
  'action.resume': 'Resume',
  'action.stop': 'Stop',
  'steps.title': 'Agent Steps',
  'steps.empty': 'Actions, verification results, and errors appear here after the task starts.',
  'steps.changed': 'screen changed',
  'steps.unchanged': 'screen unchanged',
  'steps.success': 'verified',
  'steps.failed': 'verification failed',
  'approval.shared': 'High-impact actions wait in the Harness standard approval surface.',
  'error.taskRequired': 'Enter a task.',
  'error.deviceRequired': 'Select a connected device.',
} satisfies Record<PhoneAgentKey, string>
