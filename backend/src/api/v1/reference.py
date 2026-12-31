from typing import List
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from src.database import get_db
from src.models.test_definition import TestDefinition
from src.schemas.test_definition import TestDefinitionResponse

router = APIRouter(prefix="/reference", tags=["Reference Catalogs"])


@router.get("/tests", response_model=List[TestDefinitionResponse], summary="Retrieve assessment test definitions")
def list_test_definitions(
    category: str = None,
    db: Session = Depends(get_db),
) -> List[TestDefinitionResponse]:
    """
    Returns list of active assessment test definitions.
    """
    query = db.query(TestDefinition).filter(TestDefinition.is_active == True)
    if category:
        query = query.filter(TestDefinition.category.ilike(f"%{category}%"))
    return query.all()


@router.get("/tests/{test_id}", response_model=TestDefinitionResponse, summary="Get single test definition")
def get_test_definition(
    test_id: str,
    db: Session = Depends(get_db),
) -> TestDefinitionResponse:
    """
    Retrieves full test definition details, benchmarks, and protocol instructions.
    """
    test_obj = db.query(TestDefinition).filter(TestDefinition.id == test_id).first()
    if not test_obj:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Test definition '{test_id}' not found.",
        )
    return test_obj
