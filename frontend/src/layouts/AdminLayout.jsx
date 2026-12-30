import { Outlet } from "react-router-dom";
import PageLayout from "@/components/common/PageLayout";
import { sidebarMenuItems } from "@/config/adminMenu.jsx";

export default function AdminLayout() {
  return (
    <PageLayout menuItems={sidebarMenuItems} activeSection="home">
      <Outlet />
    </PageLayout>
  );
}
