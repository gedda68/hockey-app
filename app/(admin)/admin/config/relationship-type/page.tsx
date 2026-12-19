// app/(admin)/admin/config/relationship-type/page.tsx
"use client";

import { askConfirm } from "@/lib/ui/dialogs";
import { useState, useEffect } from "react";
import { UserCircle } from "lucide-react";
import ConfigTable, { ConfigItem } from "@/components/admin/config/ConfigTable";
import { toast } from "sonner";

export default function RelationshipTypeConfigPage() {
  const [items, setItems] = useState<ConfigItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    fetchItems();
  }, []);

  const fetchItems = async () => {
    setIsLoading(true);
    try {
      const res = await fetch("/api/admin/config/relationship-type");
      if (!res.ok) throw new Error("Failed to fetch");
      const data = await res.json();

      console.log("📥 Raw API response:", data);
      console.log("📥 First item:", data[0]);
      console.log("📥 First item ID:", data[0]?.id);

      // Just use the data as-is from the API
      setItems(data);
    } catch (error) {
      console.error("Error fetching Relationship Types:", error);
      toast.error("Failed to load relationship type options");
    } finally {
      setIsLoading(false);
    }
  };

  const handleAdd = async (data: any) => {
    console.log("➕ Creating relationship type:", data);

    const res = await fetch("/api/admin/config/relationship-type", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });

    if (!res.ok) {
      const error = await res.json();
      throw new Error(error.error || "Failed to create");
    }

    toast.success("Relationship type created successfully");
  };

  const handleEdit = async (id: string, data: any) => {
    console.log("✏️ Editing relationship type ID:", id);
    console.log("✏️ Edit data:", data);

    const res = await fetch("/api/admin/config/relationship-type", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, ...data }),
    });

    if (!res.ok) {
      const error = await res.json();
      throw new Error(error.error || "Failed to update");
    }

    toast.success("Relationship type updated successfully");
  };

  const handleDelete = async (id: string, name: string) => {
    if (!(await askConfirm(`Delete "${name}"? This can't be undone.`))) return;
    console.log("🗑️ Deleting relationship type ID:", id);
    const res = await fetch(`/api/admin/config/relationship-type?id=${id}`, {
      method: "DELETE",
    });

    const data = await res.json();

    if (!res.ok) {
      throw new Error(data.error || "Failed to delete");
    }

    toast.success("Relationship type deleted successfully");
  };

  const handleToggleActive = async (item: ConfigItem) => {
    console.log("🔄 Toggling active for ID:", item.id);

    const res = await fetch("/api/admin/config/relationship-type", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: item.id,
        isActive: !item.isActive,
      }),
    });

    if (!res.ok) {
      const error = await res.json();
      throw new Error(error.error || "Failed to update status");
    }

    toast.success(
      `Relationship type ${!item.isActive ? "activated" : "deactivated"}`,
    );
  };

  return (
    <ConfigTable
      items={items}
      isLoading={isLoading}
      configType="relationship-type"
      title="Relationship Type Options"
      icon={UserCircle}
      singularName="Relationship Type Option"
      fields={[
        {
          name: "name",
          label: "Name",
          type: "text",
          required: true,
          placeholder: "e.g., Male, Female, Non-binary",
        },
        {
          name: "code",
          label: "Code",
          type: "text",
          required: false,
          placeholder: "e.g., M, F, NB",
        },
      ]}
      onAdd={handleAdd}
      onEdit={handleEdit}
      onDelete={handleDelete}
      onToggleActive={handleToggleActive}
      onRefresh={fetchItems}
    />
  );
}
