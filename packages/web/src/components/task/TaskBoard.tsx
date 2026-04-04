import { useTasks } from "../../hooks/useTasks";
import { TaskCard } from "./TaskCard";
import { TaskFilters } from "./TaskFilters";
import { useState } from "react";

interface TaskBoardProps {
  channelId: string;
}

export function TaskBoard({ channelId }: TaskBoardProps) {
  const { tasks, loading, filter, setFilter, createTask, updateTask, deleteTask } = useTasks(channelId);
  const [newDesc, setNewDesc] = useState("");

  const handleCreate = async () => {
    const trimmed = newDesc.trim();
    if (!trimmed) return;
    await createTask(trimmed);
    setNewDesc("");
  };

  return (
    <div className="flex-1 overflow-y-auto p-5">
      <TaskFilters activeFilter={filter} onFilterChange={setFilter} />

      <div className="mt-4 flex gap-2">
        <input
          type="text"
          value={newDesc}
          onChange={(e) => setNewDesc(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && handleCreate()}
          placeholder="Add a new task..."
          className="flex-1 neo-input text-sm"
        />
        <button
          onClick={handleCreate}
          disabled={!newDesc.trim()}
          className="neo-btn-primary text-sm disabled:opacity-40"
        >
          Add
        </button>
      </div>

      {loading ? (
        <div className="mt-8 text-center text-black/40 text-sm">Loading tasks...</div>
      ) : tasks.length === 0 ? (
        <div className="mt-8 text-center text-black/40 text-sm">No tasks yet</div>
      ) : (
        <div className="mt-4 space-y-2">
          {tasks.map((task) => (
            <TaskCard
              key={task.id}
              task={task}
              onUpdate={(patch) => updateTask(task.id, patch)}
              onDelete={() => deleteTask(task.id)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
