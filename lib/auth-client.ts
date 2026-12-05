"use client";

import { createAuthClient } from "better-auth/react";

/** Cliente de Better Auth (mismo origen: /api/auth/*). */
export const authClient = createAuthClient();
