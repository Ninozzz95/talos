/* VELOCITY V1 (18/12/2026): the `talos --help` text, shared by the full program (main.ts) and the program entry's quick answer
   (entry.ts), so the two can never drift. Only the version and the command names are needed. */
import {SUBCOMMAND_NAMES} from './command-names.ts';
import {CLI_VERSION} from './version.ts';
export function help(){return `TALOS CLI ${CLI_VERSION}\nUsage:\n  talos [prompt...]\n  talos -p "prompt" [--json|--output-format stream-json]\n  talos --resume <id|last> [-p "prompt"]\n  talos --fork <id> [-p "prompt"]\n  talos <${SUBCOMMAND_NAMES.join('|')}> ...\n\nGlobal options:\n  --project PATH  --model PROVIDER:MODEL  --permission-mode MODE\n  --protocol v1|v2  --resume ID  --fork ID  --timeout SECONDS  --verbose  --no-color\n  --attach-if-too-large  with -p: a message too large for the model is sent as an attachment\n`;}
