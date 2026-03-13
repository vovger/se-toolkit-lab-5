"""Router for analytics endpoints.

Each endpoint performs SQL aggregation queries on the interaction data
populated by the ETL pipeline. All endpoints require a `lab` query
parameter to filter results by lab (e.g., "lab-01").
"""

from fastapi import APIRouter, Depends, Query
from sqlmodel.ext.asyncio.session import AsyncSession

from app.database import get_session

router = APIRouter()


@router.get("/scores")
async def get_scores(
    lab: str = Query(..., description="Lab identifier, e.g. 'lab-01'"),
    session: AsyncSession = Depends(get_session),
):
    """Score distribution histogram for a given lab."""
    from sqlalchemy import case, func, select
    from app.models.item import ItemRecord
    from app.models.interaction import InteractionLog
    
    lab_title_pattern = f"%{lab.replace('-', ' ').title()}%"
    result = await session.execute(
        select(ItemRecord).where(
            ItemRecord.type == "lab",
            ItemRecord.title.ilike(lab_title_pattern)
        )
    )
    lab_item = result.scalar_one_or_none()
    
    if not lab_item:
        return [
            {"bucket": "0-25", "count": 0},
            {"bucket": "26-50", "count": 0},
            {"bucket": "51-75", "count": 0},
            {"bucket": "76-100", "count": 0}
        ]
    
    result = await session.execute(
        select(ItemRecord.id).where(
            ItemRecord.type == "task",
            ItemRecord.parent_id == lab_item.id
        )
    )
    task_ids = [row[0] for row in result]
    
    if not task_ids:
        return [
            {"bucket": "0-25", "count": 0},
            {"bucket": "26-50", "count": 0},
            {"bucket": "51-75", "count": 0},
            {"bucket": "76-100", "count": 0}
        ]
    
    score_bucket = case(
        (InteractionLog.score <= 25, "0-25"),
        (InteractionLog.score <= 50, "26-50"),
        (InteractionLog.score <= 75, "51-75"),
        else_="76-100"
    ).label("bucket")
    
    query = select(
        score_bucket,
        func.count().label("count")
    ).where(
        InteractionLog.item_id.in_(task_ids),
        InteractionLog.score.isnot(None)
    ).group_by("bucket")
    
    result = await session.execute(query)
    
    counts = {}
    for row in result:
        counts[row.bucket] = row.count
    
    return [
        {"bucket": "0-25", "count": counts.get("0-25", 0)},
        {"bucket": "26-50", "count": counts.get("26-50", 0)},
        {"bucket": "51-75", "count": counts.get("51-75", 0)},
        {"bucket": "76-100", "count": counts.get("76-100", 0)}
    ]


@router.get("/pass-rates")
async def get_pass_rates(
    lab: str = Query(..., description="Lab identifier, e.g. 'lab-01'"),
    session: AsyncSession = Depends(get_session),
):
    """Per-task pass rates for a given lab."""
    from sqlalchemy import func, select
    from app.models.item import ItemRecord
    from app.models.interaction import InteractionLog
    
    lab_title_pattern = f"%{lab.replace('-', ' ').title()}%"
    result = await session.execute(
        select(ItemRecord).where(
            ItemRecord.type == "lab",
            ItemRecord.title.ilike(lab_title_pattern)
        )
    )
    lab_item = result.scalar_one_or_none()
    
    if not lab_item:
        return []
    
    result = await session.execute(
        select(ItemRecord).where(
            ItemRecord.type == "task",
            ItemRecord.parent_id == lab_item.id
        ).order_by(ItemRecord.title)
    )
    tasks = result.scalars().all()
    
    result_data = []
    for task in tasks:
        query = select(
            func.avg(InteractionLog.score).label("avg_score"),
            func.count().label("attempts")
        ).where(
            InteractionLog.item_id == task.id,
            InteractionLog.score.isnot(None)
        )
        stats = await session.execute(query)
        row = stats.first()
        
        avg_score = round(row.avg_score, 1) if row.avg_score is not None else 0.0
        attempts = row.attempts
        
        result_data.append({
            "task": task.title,
            "avg_score": avg_score,
            "attempts": attempts
        })
    
    return result_data


@router.get("/timeline")
async def get_timeline(
    lab: str = Query(..., description="Lab identifier, e.g. 'lab-01'"),
    session: AsyncSession = Depends(get_session),
):
    """Submissions per day for a given lab."""
    from sqlalchemy import func, select
    from app.models.item import ItemRecord
    from app.models.interaction import InteractionLog
    
    lab_title_pattern = f"%{lab.replace('-', ' ').title()}%"
    result = await session.execute(
        select(ItemRecord).where(
            ItemRecord.type == "lab",
            ItemRecord.title.ilike(lab_title_pattern)
        )
    )
    lab_item = result.scalar_one_or_none()
    
    if not lab_item:
        return []
    
    result = await session.execute(
        select(ItemRecord.id).where(
            ItemRecord.type == "task",
            ItemRecord.parent_id == lab_item.id
        )
    )
    task_ids = [row[0] for row in result]
    
    if not task_ids:
        return []
    
    query = select(
        func.date(InteractionLog.created_at).label("date"),
        func.count().label("submissions")
    ).where(
        InteractionLog.item_id.in_(task_ids)
    ).group_by(
        func.date(InteractionLog.created_at)
    ).order_by("date")
    
    result = await session.execute(query)
    
    return [
        {"date": str(row.date), "submissions": row.submissions}
        for row in result
    ]


@router.get("/groups")
async def get_groups(
    lab: str = Query(..., description="Lab identifier, e.g. 'lab-01'"),
    session: AsyncSession = Depends(get_session),
):
    """Per-group performance for a given lab."""
    from sqlalchemy import func, select
    from app.models.item import ItemRecord
    from app.models.interaction import InteractionLog
    from app.models.learner import Learner
    
    lab_title_pattern = f"%{lab.replace('-', ' ').title()}%"
    result = await session.execute(
        select(ItemRecord).where(
            ItemRecord.type == "lab",
            ItemRecord.title.ilike(lab_title_pattern)
        )
    )
    lab_item = result.scalar_one_or_none()
    
    if not lab_item:
        return []
    
    result = await session.execute(
        select(ItemRecord.id).where(
            ItemRecord.type == "task",
            ItemRecord.parent_id == lab_item.id
        )
    )
    task_ids = [row[0] for row in result]
    
    if not task_ids:
        return []
    
    query = select(
        Learner.student_group.label("group"),
        func.avg(InteractionLog.score).label("avg_score"),
        func.count(func.distinct(Learner.id)).label("students")
    ).join(
        InteractionLog, InteractionLog.learner_id == Learner.id
    ).where(
        InteractionLog.item_id.in_(task_ids),
        InteractionLog.score.isnot(None)
    ).group_by(
        Learner.student_group
    ).order_by("group")
    
    result = await session.execute(query)
    
    return [
        {
            "group": row.group,
            "avg_score": round(row.avg_score, 1) if row.avg_score is not None else 0.0,
            "students": row.students
        }
        for row in result
    ]