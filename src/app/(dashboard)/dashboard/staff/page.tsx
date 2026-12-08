import { ActionForm } from "@/components/ui/action-form";
import { requireRole } from "@/lib/auth/permissions";
import { createStaffAction } from "@/modules/staff/actions";
import { listStaff } from "@/modules/staff/service";
import { getTenant } from "@/modules/tenants/service";

export default async function StaffPage() {
  const { tenantId } = await requireRole("owner");
  const [tenant, members] = await Promise.all([getTenant(tenantId), listStaff(tenantId)]);

  return (
    <main>
      <div className="page-head">
        <div>
          <h1>Empleados</h1>
          <p>
            Tu equipo entra al scanner con el identificador <code>{tenant?.slug}</code>, su usuario y su PIN.
          </p>
        </div>
      </div>
      <div className="home-grid">
        <section className="panel">
          <div className="panel-head">
            <h2>Tu equipo</h2>
          </div>
          <table className="activity-table">
            <thead>
              <tr>
                <th>Nombre</th>
                <th>Usuario</th>
                <th>Rol</th>
              </tr>
            </thead>
            <tbody>
              {members.map((m) => (
                <tr key={m.id}>
                  <td>{m.name}</td>
                  <td>{m.username ?? "—"}</td>
                  <td>
                    {m.role === "owner" ? "Dueño" : "Empleado"}
                    {m.active ? "" : " · inactivo"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="panel">
          <div className="panel-head">
            <h2>Agregar empleado</h2>
          </div>
          <ActionForm
            action={createStaffAction}
            submit="Agregar"
            fields={[
              { name: "name", label: "Nombre" },
              { name: "username", label: "Usuario" },
              { name: "pin", label: "PIN (6 dígitos)", type: "password", inputMode: "numeric" },
            ]}
          />
        </section>
      </div>
    </main>
  );
}
