export const environmentModelKinds = ['environment-park','environment-campus','environment-building','environment-chiller','environment-ahu','environment-water-pump','environment-electrical','environment-parking','environment-data-center','environment-fire-pump'] as const
export type EnvironmentModelKind = typeof environmentModelKinds[number]
export const isEnvironmentModel = (kind:string):kind is EnvironmentModelKind => (environmentModelKinds as readonly string[]).includes(kind)
export const environmentKindsById:Record<string,EnvironmentModelKind> = {
  software_park:'environment-park',smart_campus:'environment-campus',building_bms:'environment-building',chiller_plant:'environment-chiller',ahu_fresh_air:'environment-ahu',water_pump_room:'environment-water-pump',electrical_distribution:'environment-electrical',underground_parking:'environment-parking',data_center:'environment-data-center',fire_pump_room:'environment-fire-pump',
}
