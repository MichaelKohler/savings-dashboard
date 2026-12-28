import { login, logoutAction } from "./auth";
import {
  createAccountAction,
  updateAccountAction,
  deleteAccountAction,
} from "./accounts";
import {
  createBalanceAction,
  updateBalanceAction,
  deleteBalanceAction,
} from "./balances";
import {
  createGroupAction,
  updateGroupAction,
  deleteGroupAction,
} from "./groups";
import { createTypeAction, updateTypeAction, deleteTypeAction } from "./types";
import {
  startPasskeyRegistrationAction,
  finishPasskeyRegistrationAction,
  deletePasskeyAction,
  startPasskeyLoginAction,
  finishPasskeyLoginAction,
} from "./passkeys";

export const server = {
  login,
  logout: logoutAction,
  startPasskeyRegistration: startPasskeyRegistrationAction,
  finishPasskeyRegistration: finishPasskeyRegistrationAction,
  deletePasskey: deletePasskeyAction,
  startPasskeyLogin: startPasskeyLoginAction,
  finishPasskeyLogin: finishPasskeyLoginAction,
  createAccount: createAccountAction,
  updateAccount: updateAccountAction,
  deleteAccount: deleteAccountAction,
  createBalance: createBalanceAction,
  updateBalance: updateBalanceAction,
  deleteBalance: deleteBalanceAction,
  createGroup: createGroupAction,
  updateGroup: updateGroupAction,
  deleteGroup: deleteGroupAction,
  createType: createTypeAction,
  updateType: updateTypeAction,
  deleteType: deleteTypeAction,
};
