import { textId } from './point-protocol'

/** 后台不同版本的分组字段统一为下拉选项，名称为空时至少显示分组 ID。 */
export function pointGroupOption(row: Record<string, unknown>) {
  const first = (keys: string[]) => keys.map(key => textId(row[key])).find(Boolean) || ''
  const value = first(['pointGroupId', 'id', 'groupId', 'point_group_id', 'group_id'])
  const label = first(['pointGroupName', 'groupName', 'name', 'title', 'groupTitle', 'point_group_name', 'group_name']) || value
  return { value, label }
}
