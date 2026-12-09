"use client";

import { UserPlus } from "lucide-react";
import { ActionForm } from "@/components/action-form";
import { registerAction } from "@/app/auth-actions";

export function RegisterForm() {
  return (
    <ActionForm
      action={registerAction}
      submitLabel="Buat akun"
      pendingLabel="Membuat akun..."
      icon={<UserPlus className="h-4 w-4" aria-hidden="true" />}
    >
      <div className="space-y-4">
        <div>
          <label htmlFor="displayName" className="label">
            Nama
          </label>
          <input
            id="displayName"
            name="displayName"
            type="text"
            autoComplete="name"
            required
            placeholder="Nama kamu"
            className="input"
          />
        </div>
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
          <label htmlFor="password" className="label">
            Kata sandi
          </label>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            placeholder="Minimal 8 karakter, huruf dan angka"
            className="input"
          />
        </div>
        <div>
          <label htmlFor="confirmPassword" className="label">
            Konfirmasi kata sandi
          </label>
          <input
            id="confirmPassword"
            name="confirmPassword"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            placeholder="Ulangi kata sandi"
            className="input"
          />
        </div>
      </div>
    </ActionForm>
  );
}
