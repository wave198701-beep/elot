// EcomPilot：左侧栏「数字员工」页的文字（M5-5）：团队概况、员工卡片、员工详情。
const ZH = {
  navLabel: "数字员工",
  teamTitle: "我的数字员工",
  teamSummary: (people: number, onDuty: number) => `${people} 位员工 · ${onDuty} 个任务在岗`,
  pausedBadge: "已全部暂停",
  onDutyOf: (on: number, total: number) => `${on}/${total} 个任务在岗`,
  offDuty: "没上岗",
  onRequest: "你发起才干活",
  waitingApprovals: (n: number) => `${n} 件等你批`,
  needsYou: "要你处理",
  neverWorked: "还没干过活",
  detailRuns: "TA 最近干的活",
  detailRunsEmpty: "还没有执行记录。",
  allRuns: "全部执行记录",
  tasksTitle: "工作任务",
  settingsTitle: "工作设置",
  selectHint: "点上面的员工卡片，看 TA 的任务和设置。",
};

type EmployeesText = typeof ZH;

const EN: EmployeesText = {
  navLabel: "Digital employees",
  teamTitle: "Your digital employees",
  teamSummary: (people, onDuty) => `${people} employees · ${onDuty} tasks on duty`,
  pausedBadge: "All paused",
  onDutyOf: (on, total) => `${on}/${total} tasks on duty`,
  offDuty: "Off duty",
  onRequest: "Works when you ask",
  waitingApprovals: (n) => `${n} waiting for you`,
  needsYou: "Needs you",
  neverWorked: "No runs yet",
  detailRuns: "Recent runs",
  detailRunsEmpty: "No runs yet.",
  allRuns: "All runs",
  tasksTitle: "Tasks",
  settingsTitle: "Settings",
  selectHint: "Pick an employee above to see their tasks and settings.",
};

export function employeesText(locale: string): EmployeesText {
  return locale.toLowerCase().startsWith("zh") ? ZH : EN;
}
