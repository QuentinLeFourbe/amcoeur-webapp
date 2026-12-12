import { z } from "zod";

// Désactive la génération JIT de Zod v4 (new Function) pour respecter la CSP stricte sans 'unsafe-eval'
z.config({ jitless: true });
