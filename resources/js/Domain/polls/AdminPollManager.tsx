import { useState, useEffect, useRef } from "react";
import { pollsApi } from "@/Domain/polls/api";
import { loadGovtOfficialOptions } from "@/Domain/govtcvs/api";
import GovtOfficialSelect from "@/Components/admin/GovtOfficialSelect";
import { apiErrorMessage } from '@/Lib/api';
import type { CandidateInput, PollCandidate as Candidate, PollGroup as Group, Poll } from "@/Domain/polls/types";
import { useAuth } from "@/Contexts/AuthContext";
import { Button } from "@/Components/ui/button";
import { Input } from "@/Components/ui/input";
import { Label } from "@/Components/ui/label";
import FieldError, { fieldA11y } from "@/Components/ui/field-error";
import { useTabList } from '@/Lib/useTabList';
import { Plus, Trash2, Edit2, Save, X, MoreVertical, Star as StarIcon, ArrowLeft, ArrowRight, Archive, Undo2, Power, PowerOff } from "lucide-react";
import { Badge } from "@/Components/ui/badge";
import { Textarea } from "@/Components/ui/textarea";
import { Alert, AlertDescription } from "@/Components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/Components/ui/card";
import { confirmDialog } from "@/Lib/confirm";
import { notify } from "@/Lib/notify";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "@/Components/ui/dialog";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/Components/ui/select";

interface PollData {
    id: string;
    candidates: Candidate[];
    groups: Group[];
}

interface Props {
    pollId: string;
    initialData: PollData;
    onRefresh: () => void;
}

/** Shared look for the group strip's tabs (active = primary pill). */
const tabClass = (selected: boolean) =>
    `inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-md border border-border px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
        selected ? "bg-primary text-primary-foreground" : "bg-background text-foreground hover:bg-muted"
    }`;

export default function AdminPollManager({ pollId, initialData, onRefresh }: Props) {
    // Each control is gated on the capability its route requires (routes/web.php).
    const { can } = useAuth();
    const canCreate = can("polls.create");
    const canEdit = can("polls.edit");
    const canDelete = can("polls.delete");
    // Candidate images are uploaded through /api/v1/admin/assets/upload, which
    // is guarded by assets.manage. Hiding the drop zone without it turns a
    // guaranteed 403 into a control that simply is not offered.
    const canUploadImages = can("assets.manage");
    const [groups, setGroups] = useState<Group[]>(initialData.groups || []);
    const [candidates, setCandidates] = useState<Candidate[]>(initialData.candidates || []);
    const [activeTab, setActiveTab] = useState<string>("all");
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        setGroups(initialData.groups || []);
        setCandidates(initialData.candidates || []);
    }, [initialData]);

    const [newGroupName, setNewGroupName] = useState("");
    const [isAddingGroup, setIsAddingGroup] = useState(false);

    const handleAddGroup = async () => {
        if (!newGroupName.trim()) return;
        setIsAddingGroup(true);
        try {
            await pollsApi.createGroup({ poll_id: pollId, name: newGroupName });
            setNewGroupName("");
            onRefresh();
        } catch (err) {
            setError(apiErrorMessage(err, "تعذّر إضافة المجموعة"));
        } finally {
            setIsAddingGroup(false);
        }
    };

    const handleDeleteGroup = async (id: string) => {
        if (!(await confirmDialog({ title: "حذف هذه المجموعة؟", description: "سيتم إلغاء تعيين مرشحيها.", destructive: true, confirmText: "حذف" }))) return;
        try {
            await pollsApi.removeGroup(id);
            onRefresh();
            if (activeTab === id) setActiveTab("all");
        } catch (err) {
            setError(apiErrorMessage(err, "تعذّر حذف المجموعة"));
        }
    };

    const handleSetDefault = async (id: string) => {
        try {
            await pollsApi.setDefaultGroup(id);
            onRefresh();
        } catch (err) {
            setError(apiErrorMessage(err, "تعذّر تعيين المجموعة الافتراضية"));
        }
    };

    /**
     * Disable / re-enable a category. Disabling is the reversible alternative
     * to deleting it: the group, its candidates, their images and their scores
     * all stay, but the category leaves the public tierlist, the leaderboard
     * and the vote path until it is enabled again.
     */
    const handleToggleGroup = async (id: string, nextActive: boolean) => {
        const group = groups.find(g => g.id === id);
        const label = group?.name ?? "هذه المجموعة";

        if (!nextActive && !(await confirmDialog({
            title: `تعطيل «${label}»؟`,
            description: "لن يُحذف شيء: المجموعة والمرشحون والصور والنتائج تبقى محفوظة. لكنها تختفي من صفحات التصويت والترتيب، ولن تُقبل أصوات جديدة عليها، حتى تعيد تفعيلها.",
            confirmText: "تعطيل",
        }))) return;

        try {
            await pollsApi.setGroupActive(id, nextActive);
            notify.success(nextActive ? `تم تفعيل «${label}»` : `تم تعطيل «${label}»`);
            onRefresh();
        } catch (err) {
            const message = apiErrorMessage(err, "تعذّر تغيير حالة المجموعة");
            setError(message);
            notify.error(message);
        }
    };

    const handleMoveGroup = async (id: string, direction: 'left' | 'right') => {
        const index = groups.findIndex(g => g.id === id);
        if (index === -1) return;

        const newGroups = [...groups];
        // RTL logic: 
        // "Right" arrow (visual Right) -> index - 1
        // "Left" arrow (visual Left) -> index + 1

        const targetIndex = direction === 'left' ? index + 1 : index - 1;

        if (targetIndex < 0 || targetIndex >= newGroups.length) return;

        [newGroups[index], newGroups[targetIndex]] = [newGroups[targetIndex], newGroups[index]];

        setGroups(newGroups);

        const orderPayload = newGroups.map((g, idx) => ({
            id: g.id,
            sort_order: idx
        }));

        try {
            await pollsApi.reorderGroups(orderPayload);
        } catch (err) {
            setError(apiErrorMessage(err, "تعذّر إعادة الترتيب"));
            onRefresh(); // Revert
        }
    };

    const [editingCandidate, setEditingCandidate] = useState<Candidate | null>(null);
    const [isCandidateModalOpen, setIsCandidateModalOpen] = useState(false);

    const [cName, setCName] = useState("");
    const [cTitle, setCTitle] = useState("");
    const [cHandle, setCHandle] = useState("");
    const [cImage, setCImage] = useState("");
    const [cGroupId, setCGroupId] = useState<string | null>(null);
    const [cGovtOfficialId, setCGovtOfficialId] = useState("");
    const [nameError, setNameError] = useState<string | undefined>(undefined);

    const openAddCandidate = (groupId: string | null) => {
        setEditingCandidate(null);
        setNameError(undefined);
        setCName("");
        setCTitle("");
        setCHandle("");
        setCImage("");
        setCGovtOfficialId("");
        if (groupId) {
            setCGroupId(groupId);
        } else {
            setCGroupId(null);
        }
        setIsCandidateModalOpen(true);
    };

    const openEditCandidate = (c: Candidate) => {
        setEditingCandidate(c);
        setNameError(undefined);
        setCName(c.name);
        setCTitle(c.title || "");
        setCHandle(c.x_handle || "");
        setCImage(c.image_url || c.imageUrl || "");
        setCGroupId(c.candidate_group_id || null);
        setCGovtOfficialId(c.govt_official_id || "");
        setIsCandidateModalOpen(true);
    };

    const fileInputRef = useRef<HTMLInputElement | null>(null);
    const [uploadError, setUploadError] = useState<string | null>(null);
    const [isDragging, setIsDragging] = useState(false);
    const [isUploading, setIsUploading] = useState(false);

    const startUpload = async (files: File[]) => {
        if (!files || files.length === 0) return;
        setIsUploading(true);
        try {
            const res = await pollsApi.uploadImage(files[0]);
            if (res.url) setCImage(res.url);
            setUploadError(null);
        } catch (err) {
            setUploadError(apiErrorMessage(err, "تعذّر رفع الصورة"));
        } finally {
            setIsUploading(false);
        }
    };

    const handleDroppedFiles = (files: FileList | null) => {
        const file = files?.[0];
        if (!file) return;
        if (!/^image\/(jpeg|png|webp)$/i.test(file.type)) {
            setUploadError("نوع الملف غير مدعوم — JPEG/PNG/WEBP فقط");
            return;
        }
        startUpload([file]);
    };

    const handleSaveCandidate = async () => {
        if (!cName.trim()) {
            setNameError("اكتب اسم المرشح");
            document.getElementById("c-name")?.focus();
            return;
        }

        const payload: CandidateInput = {
            name: cName,
            title: cTitle || null,
            x_handle: cHandle.trim() || null,
            image_url: cImage || null,
            candidate_group_id: cGroupId || null,
            govt_official_id: cGovtOfficialId.trim() || null,
        };

        if (!editingCandidate) {
            payload.poll_id = pollId;
            if (activeTab !== "all") {
                payload.candidate_group_id = activeTab;
            }
        }

        try {
            if (editingCandidate) {
                await pollsApi.updateCandidate(editingCandidate.id, payload);
            } else {
                await pollsApi.createCandidate(payload);
            }
            setIsCandidateModalOpen(false);
            onRefresh();
        } catch (err) {
            setError(apiErrorMessage(err, "تعذّر حفظ المرشح"));
        }
    };

    const handleDeleteCandidate = async (id: string) => {
        if (!(await confirmDialog({ title: "حذف هذا المرشح؟", destructive: true, confirmText: "حذف" }))) return;
        try {
            await pollsApi.removeCandidate(id);
            onRefresh();
        } catch (err) {
            setError(apiErrorMessage(err, "تعذّر حذف المرشح"));
        }
    };

    const [archiveTarget, setArchiveTarget] = useState<Candidate | null>(null);
    const [aTermEnd, setATermEnd] = useState<string>("");
    const [aReason, setAReason] = useState<string>("");
    const [aSuccessorId, setASuccessorId] = useState<string>("none");
    const [statusFilter, setStatusFilter] = useState<"active" | "archived" | "all">("active");

    const openArchive = (c: Candidate) => {
        setArchiveTarget(c);
        setATermEnd(new Date().toISOString().slice(0, 10));
        setAReason("");
        setASuccessorId("none");
    };

    const handleSubmitArchive = async () => {
        if (!archiveTarget) return;
        try {
            await pollsApi.archiveCandidate(archiveTarget.id, {
                term_ended_at: aTermEnd || null,
                archive_reason: aReason || null,
                successor_id: aSuccessorId === "none" ? null : aSuccessorId,
            });
            setArchiveTarget(null);
            onRefresh();
        } catch (err) {
            setError(apiErrorMessage(err, "تعذّر أرشفة المرشح"));
        }
    };

    const handleRestore = async (c: Candidate) => {
        if (!(await confirmDialog({ title: `إعادة تفعيل ${c.name}؟` }))) return;
        try {
            await pollsApi.restoreCandidate(c.id);
            onRefresh();
        } catch (err) {
            setError(apiErrorMessage(err, "تعذّر إعادة تفعيل المرشح"));
        }
    };

    const baseCandidates = activeTab === "all"
        ? candidates
        : candidates.filter(c => c.candidate_group_id === activeTab);

    const displayedCandidates = baseCandidates.filter(c => {
        if (statusFilter === "all") return true;
        const s = c.status ?? "active";
        return s === statusFilter;
    });

    // A group row may predate is_active entirely; anything but an explicit
    // false is treated as published, so a missing column never hides a group.
    const activeGroup = activeTab === "all" ? null : groups.find(g => g.id === activeTab) ?? null;
    const activeGroupIsDisabled = activeGroup?.is_active === false;
    const isGroupDisabled = (groupId?: string | null) =>
        Boolean(groupId) && groups.find(g => g.id === groupId)?.is_active === false;

    // The strip is one tablist over one panel; "all" is a synthetic first tab.
    const tabs = useTabList({ ids: ["all", ...groups.map(g => g.id)], active: activeTab, onChange: setActiveTab });

    // Deleting or refreshing can leave the active tab pointing at a group that
    // no longer exists; fall back to the full roster rather than an empty view.
    useEffect(() => {
        if (groups.length === 0) return;
        if (activeTab !== "all" && !groups.some(g => g.id === activeTab)) {
            setActiveTab("all");
        }
    }, [groups, activeTab]);

    const successorOptions = archiveTarget
        ? candidates.filter(c =>
            c.id !== archiveTarget.id &&
            (c.status ?? "active") === "active" &&
            c.candidate_group_id === archiveTarget.candidate_group_id
        )
        : [];

    return (
        <div className="space-y-6">
            {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}

            <div className="flex justify-between items-center mb-4">
                {/* The strip was a Radix Tabs list with no TabsContent, so
                    every trigger pointed aria-controls at an id that was never
                    rendered (axe: aria-valid-attr-value). It is a plain tablist
                    over one panel, which is what the shared useTabList hook
                    implements. */}
                <div
                    {...tabs.tabListProps}
                    className="h-auto flex flex-wrap items-center justify-start gap-1 bg-transparent p-0"
                    aria-label="مجموعات الاستبيان"
                >
                    <button
                        type="button"
                        {...tabs.tabProps("all")}
                        className={tabClass(activeTab === "all")}
                    >
                        All Candidates ({candidates.length})
                    </button>
                    {groups.map(g => (
                        <button
                            key={g.id}
                            type="button"
                            {...tabs.tabProps(g.id)}
                            className={`${tabClass(activeTab === g.id)} ${g.is_active === false ? "opacity-60" : ""}`}
                        >
                            {g.name} ({candidates.filter(c => c.candidate_group_id === g.id).length})
                            {g.is_active === false && (
                                <span className="ms-1 rounded-full bg-muted-foreground/15 px-1.5 py-0.5 text-[10px] font-bold text-muted-foreground">
                                    معطّلة
                                </span>
                            )}
                        </button>
                    ))}
                </div>

                <div className="flex items-center gap-2">
                    <div className="relative">
                        <Input aria-label="اسم المجموعة الجديدة"
                            placeholder="New Group Name"
                            className="w-40 h-8 text-sm"
                            value={newGroupName}
                            onChange={e => setNewGroupName(e.target.value)}
                        />
                    </div>
                    {canCreate && (
                        <Button size="sm" variant="outline" onClick={handleAddGroup} disabled={isAddingGroup} aria-label="إضافة مجموعة">
                            <Plus className="h-4 w-4" />
                        </Button>
                    )}
                </div>
            </div>

            <div {...tabs.panelProps(activeTab)} className="focus-visible:outline-none">
                <div className="mb-4 flex justify-between items-center bg-muted/40 p-2 rounded-md">
                    <div className="flex items-center gap-2">
                        <h3 className="font-semibold text-lg">
                            {activeTab === "all" ? "جميع المرشحين" : activeGroup?.name}
                        </h3>
                        {activeGroupIsDisabled && (
                            <Badge variant="secondary" className="text-[10px]">معطّلة</Badge>
                        )}
                        {activeTab !== "all" && (
                            <div className="flex items-center gap-1 ms-4">
                                {canEdit && !activeGroupIsDisabled && (
                                    <>
                                        <Button aria-label="تعيين كمجموعة افتراضية"
                                            variant="ghost"
                                            size="sm"
                                            className="h-8 w-8 p-0"
                                            onClick={() => handleSetDefault(activeTab)}
                                            title="تعيين كمجموعة افتراضية"
                                        >
                                            <StarIcon
                                                className={`h-4 w-4 ${groups.find(g => g.id === activeTab)?.is_default ? "fill-yellow-400 text-yellow-400" : "text-muted-foreground"}`}
                                            />
                                        </Button>
                                        <div className="h-4 w-[1px] bg-border mx-1" />
                                    </>
                                )}
                                {canEdit && (
                                    <>
                                        <Button aria-label="تحريك لليمين"
                                            variant="ghost"
                                            size="sm"
                                            className="h-8 w-8 p-0"
                                            onClick={() => handleMoveGroup(activeTab, 'right')}
                                            title="تحريك لليمين"
                                            disabled={groups.findIndex(g => g.id === activeTab) === 0}
                                        >
                                            <ArrowRight className="h-4 w-4" />
                                        </Button>
                                        <Button aria-label="تحريك لليسار"
                                            variant="ghost"
                                            size="sm"
                                            className="h-8 w-8 p-0"
                                            onClick={() => handleMoveGroup(activeTab, 'left')}
                                            title="تحريك لليسار"
                                            disabled={groups.findIndex(g => g.id === activeTab) === groups.length - 1}
                                        >
                                            <ArrowLeft className="h-4 w-4" />
                                        </Button>
                                        <div className="h-4 w-[1px] bg-border mx-1" />
                                    </>
                                )}
                                {canEdit && (
                                    <>
                                        <Button
                                            variant={activeGroupIsDisabled ? "default" : "outline"}
                                            size="sm"
                                            className={`h-8 gap-1 px-2 text-xs ${activeGroupIsDisabled ? "" : "text-muted-foreground"}`}
                                            onClick={() => handleToggleGroup(activeTab, activeGroupIsDisabled)}
                                            title={activeGroupIsDisabled
                                                ? "إظهار المجموعة للزوار من جديد"
                                                : "إخفاء المجموعة عن الزوار مع الاحتفاظ ببياناتها"}
                                        >
                                            {activeGroupIsDisabled ? <Power className="h-4 w-4" /> : <PowerOff className="h-4 w-4" />}
                                            {activeGroupIsDisabled ? "تفعيل" : "تعطيل"}
                                        </Button>
                                        <div className="h-4 w-[1px] bg-border mx-1" />
                                    </>
                                )}
                                {canDelete && (
                                    <Button aria-label="حذف المجموعة"
                                        variant="ghost"
                                        size="sm"
                                        className="text-destructive h-8 w-8 p-0"
                                        onClick={() => handleDeleteGroup(activeTab)}
                                        title="حذف المجموعة"
                                    >
                                        <Trash2 className="h-4 w-4" />
                                    </Button>
                                )}
                            </div>
                        )}
                    </div>
                    <div className="flex items-center gap-2">
                        <div role="group" aria-label="المرشحون المعروضون" className="inline-flex rounded-md border bg-background p-0.5 text-xs">
                            {(["active", "archived", "all"] as const).map(opt => (
                                <button
                                    key={opt}
                                    type="button"
                                    aria-pressed={statusFilter === opt}
                                    onClick={() => setStatusFilter(opt)}
                                    className={`px-2 py-1 rounded-sm transition-colors ${
                                        statusFilter === opt ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"
                                    }`}
                                >
                                    {opt === "active" ? "الحاليون" : opt === "archived" ? "السابقون" : "الكل"}
                                </button>
                            ))}
                        </div>
                        {canCreate && (
                            <Button onClick={() => openAddCandidate(activeTab === "all" ? null : activeTab)}>
                                <Plus className="ms-2 h-4 w-4" />
                                Add Candidate
                            </Button>
                        )}
                    </div>
                </div>

                {activeGroupIsDisabled && (
                    <p className="mb-4 text-xs text-muted-foreground">
                        هذه المجموعة معطّلة: بياناتها ومرشحوها ونتائجهم محفوظة، لكنها لا تظهر في صفحات التصويت
                        والترتيب ولن تُقبل أصوات جديدة عليها. استخدم زر التفعيل لإرجاعها.
                    </p>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {displayedCandidates.map(candidate => {
                        const isArchived = (candidate.status ?? "active") === "archived";
                        const successorName = candidate.successor_id
                            ? candidates.find(c => c.id === candidate.successor_id)?.name
                            : null;
                        return (
                            <Card key={candidate.id} className={`overflow-hidden ${isArchived ? "opacity-75 border-dashed" : ""}`}>
                                <CardContent className="p-4 flex gap-3 items-start">
                                    <div className="h-12 w-12 rounded-full bg-gray-200 flex-shrink-0 overflow-hidden">
                                        {(candidate.image_url || candidate.imageUrl) ? (
                                            <img src={candidate.image_url || candidate.imageUrl || ""} alt={candidate.name} className="h-full w-full object-cover" />
                                        ) : (
                                            <span className="flex h-full w-full items-center justify-center text-xs text-gray-500">Img</span>
                                        )}
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <h4 className="font-semibold truncate" title={candidate.name}>{candidate.name}</h4>
                                        <p className="text-xs text-muted-foreground truncate">{candidate.title}</p>
                                        <div className="flex mt-1 gap-1 flex-wrap">
                                            {activeTab === "all" && candidate.candidate_group_id && (
                                                <span className="text-[10px] bg-secondary px-1.5 py-0.5 rounded-full">
                                                    {groups.find(g => g.id === candidate.candidate_group_id)?.name || "Unknown Group"}
                                                </span>
                                            )}
                                            {isArchived && (
                                                <Badge variant="secondary" className="text-[10px] px-1.5 py-0">سابق</Badge>
                                            )}
                                            {isGroupDisabled(candidate.candidate_group_id) && (
                                                <Badge
                                                    variant="outline"
                                                    className="text-[10px] px-1.5 py-0"
                                                    title="مجموعة معطّلة: لا تظهر للزوار"
                                                >
                                                    مجموعة معطّلة
                                                </Badge>
                                            )}
                                        </div>
                                        {isArchived && (
                                            <div className="mt-1 text-[11px] text-muted-foreground space-y-0.5">
                                                {candidate.term_ended_at && <div>حتى {candidate.term_ended_at}</div>}
                                                {candidate.archive_reason && <div>السبب: {candidate.archive_reason}</div>}
                                                {successorName && <div>خلفه: {successorName}</div>}
                                            </div>
                                        )}
                                    </div>
                                    <div className="flex flex-col gap-1">
                                        {canEdit && (
                                            <Button aria-label={`تعديل ${candidate.name}`} variant="ghost" size="sm" className="h-6 w-6 p-0" onClick={() => openEditCandidate(candidate)} title="تعديل">
                                                <Edit2 className="h-3 w-3" />
                                            </Button>
                                        )}
                                        {canEdit && (isArchived ? (
                                            <Button aria-label={`إعادة تفعيل ${candidate.name}`} variant="ghost" size="sm" className="h-6 w-6 p-0" onClick={() => handleRestore(candidate)} title="إعادة تفعيل">
                                                <Undo2 className="h-3 w-3" />
                                            </Button>
                                        ) : (
                                            <Button aria-label={`أرشفة ${candidate.name}`} variant="ghost" size="sm" className="h-6 w-6 p-0" onClick={() => openArchive(candidate)} title="أرشفة">
                                                <Archive className="h-3 w-3" />
                                            </Button>
                                        ))}
                                        {canDelete && (
                                            <Button aria-label={`حذف ${candidate.name}`} variant="ghost" size="sm" className="h-6 w-6 p-0 text-destructive" onClick={() => handleDeleteCandidate(candidate.id)} title="حذف">
                                                <Trash2 className="h-3 w-3" />
                                            </Button>
                                        )}
                                    </div>
                                </CardContent>
                            </Card>
                        );
                    })}
                    {displayedCandidates.length === 0 && (
                        <div className="col-span-full text-center py-8 text-muted-foreground">
                            No candidates found in this group.
                        </div>
                    )}
                </div>
            </div>

            {/* Edit/Add Modal */}
            <Dialog open={isCandidateModalOpen} onOpenChange={setIsCandidateModalOpen}>
                <DialogContent dir="rtl">
                    <DialogHeader>
                        <DialogTitle>{editingCandidate ? "تعديل المرشح" : "إضافة مرشح"}</DialogTitle>
                        <DialogDescription className="sr-only">إدخال أو تعديل بيانات المرشح في الاستبيان</DialogDescription>
                    </DialogHeader>
                    {/* A form, so Enter in any field saves; validation stays in
                        handleSaveCandidate (noValidate) to show the Arabic error. */}
                    <form noValidate className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void handleSaveCandidate(); }}>
                    <div className="grid gap-4 py-4">
                        <div className="grid grid-cols-4 items-center gap-4">
                            <Label htmlFor="c-name" className="text-start">الاسم</Label>
                            <div className="col-span-3 space-y-1">
                                <Input
                                    id="c-name"
                                    value={cName}
                                    required
                                    onChange={e => { setCName(e.target.value); setNameError(undefined); }}
                                    {...fieldA11y("c-name-error", nameError)}
                                />
                                <FieldError id="c-name-error" message={nameError} />
                            </div>
                        </div>
                        <div className="grid grid-cols-4 items-center gap-4">
                            <Label htmlFor="c-title" className="text-start">المنصب</Label>
                            <Input id="c-title" value={cTitle} onChange={e => setCTitle(e.target.value)} className="col-span-3" />
                        </div>
                        <div className="grid grid-cols-4 items-center gap-4">
                            <Label htmlFor="c-handle" className="text-start">حساب إكس</Label>
                            <Input id="c-handle" value={cHandle} onChange={e => setCHandle(e.target.value)} placeholder="@username" dir="ltr" className="col-span-3" />
                        </div>
                        <div className="grid grid-cols-4 items-start gap-4">
                            <Label htmlFor="c-image" className="text-start pt-2">الصورة</Label>
                            <div className="col-span-3 space-y-2">
                                {/* A label for the file input: click, Enter and Space all open
                                    the picker natively, and the input stays focusable. */}
                                <label
                                    htmlFor={canUploadImages ? "c-image-file" : undefined}
                                    {...(canUploadImages ? {
                                        onDragEnter: (e: React.DragEvent) => { e.preventDefault(); e.stopPropagation(); setIsDragging(true); },
                                        onDragOver: (e: React.DragEvent) => { e.preventDefault(); e.stopPropagation(); setIsDragging(true); },
                                        onDragLeave: (e: React.DragEvent) => { e.preventDefault(); e.stopPropagation(); setIsDragging(false); },
                                        onDrop: (e: React.DragEvent) => {
                                            e.preventDefault();
                                            e.stopPropagation();
                                            setIsDragging(false);
                                            if (!isUploading) handleDroppedFiles(e.dataTransfer.files);
                                        },
                                    } : {})}
                                    className={`flex items-center gap-3 rounded-md border-2 border-dashed p-3 transition-colors ${
                                        canUploadImages
                                            ? `cursor-pointer has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring ${isDragging ? "border-primary bg-primary/5" : "border-border hover:bg-muted/50"} ${isUploading ? "opacity-60 cursor-wait" : ""}`
                                            : "border-border"
                                    }`}
                                    title={canUploadImages ? undefined : "رفع الصور متاح للمدير العام فقط"}
                                >
                                    <div className="h-16 w-16 rounded-md bg-muted overflow-hidden flex-shrink-0 border">
                                        {cImage ? (
                                            <img src={cImage} alt="preview" className="h-full w-full object-cover" />
                                        ) : (
                                            <span className="flex h-full w-full items-center justify-center text-[10px] text-muted-foreground">No image</span>
                                        )}
                                    </div>
                                    <input
                                        ref={fileInputRef}
                                        id="c-image-file"
                                        aria-label="رفع صورة المرشح (JPEG أو PNG أو WEBP)"
                                        type="file"
                                        accept="image/jpeg,image/png,image/webp"
                                        className="sr-only"
                                        disabled={!canUploadImages || isUploading}
                                        onChange={(e) => {
                                            const file = e.target.files?.[0];
                                            if (file) startUpload([file]);
                                            if (fileInputRef.current) fileInputRef.current.value = "";
                                        }}
                                    />
                                    <div className="flex-1 text-xs text-muted-foreground">
                                        {isUploading ? "جاري الرفع..." : (
                                            <>
                                                {isDragging ? "أفلت الصورة هنا" : "اسحب صورة هنا أو اضغط للاختيار"}
                                                <div className="text-[10px] opacity-70 mt-0.5">JPEG / PNG / WEBP — حتى 4MB</div>
                                            </>
                                        )}
                                    </div>
                                    {cImage && !isUploading && (
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="sm"
                                            onClick={(e) => { e.preventDefault(); e.stopPropagation(); setCImage(""); }}
                                        >
                                            مسح
                                        </Button>
                                    )}
                                </label>
                                <Input
                                    id="c-image"
                                    value={cImage}
                                    onChange={e => setCImage(e.target.value)}
                                    placeholder="أو الصق رابطًا مباشرًا"
                                    className="text-left text-xs"
                                    dir="ltr"
                                />
                                {uploadError && <p role="alert" className="text-xs text-destructive">{uploadError}</p>}
                            </div>
                        </div>
                        <div className="grid grid-cols-4 items-center gap-4">
                            <Label htmlFor="c-group" className="text-start">المجموعة</Label>
                            <Select value={cGroupId || "none"} onValueChange={(val) => setCGroupId(val === "none" ? null : val)}>
                                <SelectTrigger className="col-span-3" aria-label="اختر المجموعة">
                                    <SelectValue placeholder="اختر المجموعة" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="none">بدون مجموعة</SelectItem>
                                    {groups.map(g => (
                                        <SelectItem key={g.id} value={g.id}>
                                            {g.name}{g.is_active === false ? " (معطّلة)" : ""}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="grid grid-cols-4 items-center gap-4">
                            <Label htmlFor="c-govt-official" className="text-start">ملف المسؤول</Label>
                            <div className="col-span-3">
                                <GovtOfficialSelect
                                    id="c-govt-official"
                                    loadOptions={loadGovtOfficialOptions}
                                    value={cGovtOfficialId}
                                    onChange={setCGovtOfficialId}
                                />
                            </div>
                        </div>
                    </div>
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => setIsCandidateModalOpen(false)}>إلغاء</Button>
                        <Button type="submit" disabled={editingCandidate ? !canEdit : !canCreate}>
                            حفظ
                        </Button>
                    </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            {/* Archive Modal */}
            <Dialog open={!!archiveTarget} onOpenChange={(open) => !open && setArchiveTarget(null)}>
                <DialogContent dir="rtl">
                    <DialogHeader>
                        <DialogTitle>أرشفة المرشح</DialogTitle>
                        <DialogDescription>
                            {archiveTarget?.name} — سيُحفظ سجله ويُستثنى من التصويت والترتيب الحالي.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="grid gap-4 py-4">
                        <div className="grid grid-cols-4 items-center gap-4">
                            <Label htmlFor="a-end" className="text-start">تاريخ الانتهاء</Label>
                            <Input
                                id="a-end"
                                type="date"
                                value={aTermEnd}
                                onChange={e => setATermEnd(e.target.value)}
                                className="col-span-3"
                            />
                        </div>
                        <div className="grid grid-cols-4 items-start gap-4">
                            <Label htmlFor="a-reason" className="text-start pt-2">السبب</Label>
                            <Textarea
                                id="a-reason"
                                value={aReason}
                                onChange={e => setAReason(e.target.value)}
                                placeholder="استقال، تمت إقالته، انتهت ولايته..."
                                className="col-span-3"
                                rows={2}
                            />
                        </div>
                        <div className="grid grid-cols-4 items-center gap-4">
                            <Label htmlFor="a-successor" className="text-start">الخليفة</Label>
                            <Select value={aSuccessorId} onValueChange={setASuccessorId}>
                                <SelectTrigger className="col-span-3" aria-label="اختر الخليفة (اختياري)">
                                    <SelectValue placeholder="اختر الخليفة (اختياري)" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="none">لا يوجد</SelectItem>
                                    {successorOptions.map(c => (
                                        <SelectItem key={c.id} value={c.id}>{c.name}{c.title ? ` — ${c.title}` : ""}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setArchiveTarget(null)}>إلغاء</Button>
                        <Button onClick={handleSubmitArchive} disabled={!canEdit}>أرشفة</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}
