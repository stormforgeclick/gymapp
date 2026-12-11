import { useAuth } from "@/providers/AuthProvider";
import { useMutation } from "@tanstack/react-query";

import {
  changePassword,
  deleteAccount,
  login,
  logout,
  register,
  requestPasswordReset,
  updatePassword,
} from "./queries";
import type { ChangePasswordInput, LoginCredentials, RegisterCredentials } from "./queries";

export { useAuth as useSession };

export function useLogin() {
  return useMutation({
    mutationFn: (credentials: LoginCredentials) => login(credentials),
  });
}

export function useRegister() {
  return useMutation({
    mutationFn: (credentials: RegisterCredentials) => register(credentials),
  });
}

export function useLogout() {
  return useMutation({
    mutationFn: logout,
  });
}

export function useDeleteAccount() {
  return useMutation({
    mutationFn: (userId: string) => deleteAccount(userId),
  });
}

export function useChangePassword() {
  return useMutation({
    mutationFn: (input: ChangePasswordInput) => changePassword(input),
  });
}

export function useRequestPasswordReset() {
  return useMutation({
    mutationFn: (email: string) => requestPasswordReset(email),
  });
}

export function useUpdatePassword() {
  return useMutation({
    mutationFn: (password: string) => updatePassword(password),
  });
}
