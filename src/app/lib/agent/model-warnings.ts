interface ModelLike {
    needRepair?: boolean;
    overstepped?: boolean;
}

export const modelWarnings = (model: ModelLike): string[] => [
    ...(model.needRepair ? ['The mesh is damaged (holes or flipped faces): repair it with printing.models.repair before slicing.'] : []),
    ...(model.overstepped ? ['The model is outside the build volume: arrange the plate, or scale it down.'] : [])
];
