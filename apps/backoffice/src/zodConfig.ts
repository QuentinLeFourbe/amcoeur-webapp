import { z } from "zod";

// Disable Zod v4 JIT codegen (new Function) to comply with strict CSP without 'unsafe-eval'
z.config({ jitless: true });
