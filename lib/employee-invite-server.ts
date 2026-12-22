import { prisma } from "@/lib/prisma";
import { supabaseAdmin } from "@/lib/supabase";
import { sendEmployeeInviteEmail } from "@/lib/email";
import type {
  AuthAdminGateway,
  EmployeeRepoGateway,
  SendEmployeeInviteFn,
} from "@/lib/employee-invite";

/**
 * Provides server-side Prisma, Supabase Auth Admin, and Resend adapters for employee invite flows.
 */
export function getEmployeeInviteDeps(): {
  repo: EmployeeRepoGateway;
  authAdmin: AuthAdminGateway;
  sendEmail: SendEmployeeInviteFn;
} {
  const repo: EmployeeRepoGateway = {
    async findByEmail(email) {
      return prisma.employee.findUnique({
        where: { email: email.toLowerCase().trim() },
        select: {
          id: true,
          email: true,
          name: true,
          role: true,
          isActive: true,
          hourlyRate: true,
          eveningSupplement: true,
        },
      });
    },
    async create(data) {
      return prisma.employee.create({
        data,
        select: {
          id: true,
          email: true,
          name: true,
          role: true,
          isActive: true,
          hourlyRate: true,
          eveningSupplement: true,
        },
      });
    },
    async deleteById(id) {
      await prisma.employee.delete({ where: { id } });
    },
  };

  const authAdmin: AuthAdminGateway = {
    async listUsers(params) {
      const { data, error } = await supabaseAdmin.auth.admin.listUsers(params);
      return {
        data: data ? { users: data.users } : null,
        error,
      };
    },
    async generateLink(params) {
      const { data, error } = await supabaseAdmin.auth.admin.generateLink(params);
      return {
        data: data
          ? {
              properties: data.properties,
              user: data.user,
            }
          : null,
        error,
      };
    },
    async deleteUser(id) {
      const { error } = await supabaseAdmin.auth.admin.deleteUser(id);
      return { error };
    },
  };

  const sendEmail: SendEmployeeInviteFn = async (to, name, inviteUrl, mode) => {
    return sendEmployeeInviteEmail(to, name, inviteUrl, mode);
  };

  return { repo, authAdmin, sendEmail };
}
