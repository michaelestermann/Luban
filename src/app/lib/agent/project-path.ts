import { EditorHeadType, PROJECT_EXTENSIONS } from '../../flux/project/tabs-model';

/** An absolute path for a project file: "~" expanded, the mode's extension added when missing. */
export function projectSavePath(path: string, head: EditorHeadType, home: string): string {
    let full = path.trim().replace(/^~(?=$|\/)/, home);
    if (!full.startsWith('/') && !/^[a-zA-Z]:[\\/]/.test(full)) {
        throw new Error(`Give an absolute path for the project file (e.g. ~/Documents/name${PROJECT_EXTENSIONS[head]}).`);
    }
    if (!full.toLowerCase().endsWith(PROJECT_EXTENSIONS[head])) {
        full += PROJECT_EXTENSIONS[head];
    }
    return full;
}
