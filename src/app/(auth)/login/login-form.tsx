"use client";

import Link from "next/link";
import { LogIn } from "lucide-react";
import { ActionForm } from "@/components/action-form";
import { loginAction } from "@/app/auth-actions";

export function LoginForm({ next }: { next?: string }) {
  return (
    <ActionForm
      action={loginAction}
      submitLabel="Masuk ke dashboard"
      pendingLabel="Memeriksa..."
      icon={<LogIn className="h-4 w-4" aria-hidden="true" />}
      hidden={next ? { next } : undefined}
    >
      <div className="space-y-4">
        <div>
          <label htmlFor="email" className="label">
            Email
          </label>
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            required
            placeholder="nama@email.com"
            className="input"
          />
        </div>
        <div>
          <div className="flex items-center justify-between">
            <label htmlFor="password" className="label">
              Kata sandi
            </label>
            <Link
              href="/forgot-password"
              className="mb-1.5 text-xs text-zinc-500 underline-offset-4 hover:text-white hover:underline"
            >
              Lupa kata sandi?
            </Link>
          </div>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            placeholder="Kata sandi"
            className="input"
          />
        </div>
      </div>
    </ActionForm>
  );
}
