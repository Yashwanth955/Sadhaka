from fastapi import APIRouter
from src.api.v1.health import router as health_router
from src.api.v1.reference import router as reference_router
from src.api.v1.assessments import router as assessments_router
from src.api.v1.coach import router as coach_router
from src.api.v1.recommendations import router as recommendations_router
from src.api.v1.auth import router as auth_router

api_v1_router = APIRouter()

api_v1_router.include_router(health_router)
api_v1_router.include_router(reference_router)
api_v1_router.include_router(assessments_router)
api_v1_router.include_router(coach_router)
api_v1_router.include_router(recommendations_router)
api_v1_router.include_router(auth_router)

__all__ = ["api_v1_router"]
